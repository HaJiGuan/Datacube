/* Data Cube · 多格式文件解析
 * 统一输出：{ name, rows:[{col:value}], sourceType, meta }
 * 外部可通过 NS.Parsers.register('.ext', fn) 扩展格式（预留端口）。
 */
(function (NS) {
  'use strict';
  var U = NS.Utils, C = NS.CONFIG;
  var P = { registry: {} };

  /* ---------------- 分隔符文本 ---------------- */

  /** RFC4180 风格状态机，支持引号内换行、转义引号、CRLF、BOM */
  function parseDelimited(text, delim) {
    text = text.replace(/^\uFEFF/, '');
    var rows = [], row = [], field = '', inQ = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (inQ) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQ = false;
        } else field += ch;
      } else if (ch === '"' && field === '') {
        inQ = true;
      } else if (ch === delim) {
        row.push(field); field = '';
      } else if (ch === '\r') {
        // 忽略，等待 \n
      } else if (ch === '\n') {
        row.push(field);
        if (row.some(function (c) { return String(c).trim() !== ''; })) rows.push(row);
        row = []; field = '';
      } else field += ch;
    }
    row.push(field);
    if (row.some(function (c) { return String(c).trim() !== ''; })) rows.push(row);
    return rows;
  }

  function detectDelimiter(text) {
    var lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 12);
    if (!lines.length) return ',';
    var candidates = [',', '\t', ';', '|'];
    var best = ',', bestScore = -1;
    candidates.forEach(function (d) {
      var counts = lines.map(function (l) { return l.split(d).length - 1; });
      var nz = counts.filter(function (n) { return n > 0; }).length;
      var avg = U.mean(counts);
      var variance = U.mean(counts.map(function (n) { return Math.pow(n - avg, 2); }));
      var score = nz * 2 + avg - variance * 2 + (d === '\t' ? 0.5 : 0);
      if (score > bestScore) { bestScore = score; best = d; }
    });
    // 只有「多数行都出现、且每行数量稳定」才认定为表格文本，避免把散文误切
    var counts = lines.map(function (l) { return l.split(best).length - 1; });
    var consistent = counts.filter(function (n) { return n > 0; }).length >= Math.max(2, lines.length * 0.6);
    var stable = U.mean(counts) >= 0.8 && U.mean(counts.map(function (n) { return Math.pow(n - U.mean(counts), 2); })) < 4;
    return (consistent && stable) ? best : null;
  }

  /** 二维数组 -> 结构化行，自动识别表头 */
  function matrixToRows(matrix) {
    if (!matrix || !matrix.length) return [];
    var maxLen = matrix.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
    matrix = matrix.map(function (r) {
      var copy = r.slice(0, maxLen);
      while (copy.length < maxLen) copy.push('');
      return copy;
    });

    var first = matrix[0].map(function (v) { return String(v == null ? '' : v).trim(); });
    var numericish = first.filter(function (v) { return v !== '' && U.parseNumber(v) !== null; }).length;
    var unique = new Set(first.filter(Boolean)).size;
    var hasHeader = !(numericish / Math.max(1, first.filter(Boolean).length) > 0.6) &&
                    unique >= Math.max(1, first.filter(Boolean).length * 0.8) &&
                    first.some(Boolean);

    var names, body;
    if (hasHeader) {
      names = first.map(function (v, i) { return v || ('列' + (i + 1)); });
      body = matrix.slice(1);
    } else {
      names = first.map(function (_, i) { return '列' + (i + 1); });
      body = matrix;
    }
    // 列名去重
    var seen = {};
    names = names.map(function (n) {
      n = String(n).trim() || '字段';
      if (seen[n] != null) { seen[n]++; return n + '_' + seen[n]; }
      seen[n] = 0; return n;
    });

    return body.map(function (r) {
      var o = {};
      names.forEach(function (n, i) {
        var v = r[i];
        if (v === '' || v == null) o[n] = null;
        else if (v instanceof Date) o[n] = v;
        else if (typeof v === 'number') o[n] = v;
        else {
          var s = String(v).trim();
          var num = U.parseNumber(s);
          o[n] = (num !== null && /^[-+]?[\d.,]+([eE][-+]?\d+)?%?$/.test(s)) ? num : s;
        }
      });
      return o;
    }).filter(function (o) { return Object.keys(o).some(function (k) { return o[k] !== null && o[k] !== ''; }); });
  }

  /* ---------------- JSON ---------------- */

  function flattenValue(v) {
    if (v == null) return null;
    if (typeof v !== 'object') return v;
    if (v instanceof Date) return v;
    if (Array.isArray(v)) {
      if (v.every(function (x) { return x == null || typeof x !== 'object'; })) return v.join('、');
      return JSON.stringify(v).slice(0, 200);
    }
    return JSON.stringify(v).slice(0, 200);
  }

  function flattenObject(obj, prefix, depth, out) {
    Object.keys(obj).forEach(function (k) {
      var key = prefix ? prefix + '.' + k : k;
      var v = obj[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && depth < 2) {
        flattenObject(v, key, depth + 1, out);
      } else out[key] = flattenValue(v);
    });
    return out;
  }

  function jsonToRows(data) {
    var arr = null;
    if (Array.isArray(data)) arr = data;
    else if (data && typeof data === 'object') {
      var keys = ['data', 'records', 'items', 'rows', 'results', 'list', 'features', 'values'];
      for (var i = 0; i < keys.length; i++) {
        if (Array.isArray(data[keys[i]])) { arr = data[keys[i]]; break; }
      }
      if (!arr) {
        var objKeys = Object.keys(data);
        var allObj = objKeys.length && objKeys.every(function (k) { return data[k] && typeof data[k] === 'object' && !Array.isArray(data[k]); });
        arr = allObj ? objKeys.map(function (k) { return Object.assign({ _key: k }, data[k]); }) : [data];
      }
    }
    if (!arr) return [];
    return arr.slice(0, C.maxRows).map(function (item) {
      if (item == null) return { value: null };
      if (typeof item !== 'object') return { value: item };
      // GeoJSON feature：把 properties 提到顶层
      if (item.properties && typeof item.properties === 'object') {
        var o = flattenObject(item.properties, '', 0, {});
        if (item.geometry && item.geometry.type) o['几何类型'] = item.geometry.type;
        if (item.geometry && Array.isArray(item.geometry.coordinates)) {
          o['经度'] = item.geometry.coordinates[0];
          o['纬度'] = item.geometry.coordinates[1];
        }
        return o;
      }
      return flattenObject(item, '', 0, {});
    });
  }

  /* ---------------- XML ---------------- */

  function xmlToRows(text) {
    var doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('XML 格式不合法');
    var root = doc.documentElement;
    // 找出重复次数最多的子元素名，作为记录节点
    var all = Array.from(doc.getElementsByTagName('*'));
    var counts = {};
    all.forEach(function (n) { counts[n.tagName] = (counts[n.tagName] || 0) + 1; });
    var tag = null, max = 1;
    Object.keys(counts).forEach(function (k) { if (counts[k] > max) { max = counts[k]; tag = k; } });
    var nodes = tag ? Array.from(doc.getElementsByTagName(tag)) : [root];
    if (nodes.length < 2) nodes = Array.from(root.children);
    if (!nodes.length) return [{ [root.tagName]: U.truncate(root.textContent, 200) }];

    return nodes.slice(0, C.maxRows).map(function (node) {
      var o = {};
      Array.from(node.attributes).forEach(function (a) { o['@' + a.name] = a.value; });
      Array.from(node.children).forEach(function (ch) {
        if (!ch.children.length) o[ch.tagName] = ch.textContent.trim();
      });
      if (!Object.keys(o).length) o[node.tagName] = U.truncate(node.textContent, 200);
      return o;
    });
  }

  /* ---------------- YAML（轻量） ---------------- */

  function yamlToRows(text) {
    var lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(function (l) { return l.trim() && !/^\s*#/.test(l) && !/^---\s*$/.test(l); });
    if (!lines.length) return [];
    var seq = lines.filter(function (l) { return /^\s*-\s/.test(l); }).length > 0;
    var rows = [], cur = null, lastName = '';

    function put(k, v) {
      v = v.trim().replace(/^["']|["']$/g, '');
      var num = U.parseNumber(v);
      cur[k] = (num !== null && /^[-+]?[\d.]+$/.test(v)) ? num : (v === '' ? null : v);
    }
    lines.forEach(function (line) {
      var m = line.match(/^(\s*)-\s*(.*)$/);
      if (m) {
        if (cur) rows.push(cur);
        cur = {};
        var rest = m[2];
        var kv = rest.match(/^([^:]+):\s*(.*)$/);
        if (kv) { lastName = kv[1].trim(); put(lastName, kv[2]); }
        else if (rest.trim()) { cur['value'] = rest.trim(); lastName = ''; }
      } else {
        var kv2 = line.match(/^\s*([^:]+):\s*(.*)$/);
        if (kv2) {
          if (!cur) cur = {};
          lastName = kv2[1].trim();
          if (kv2[2].trim() !== '') put(lastName, kv2[2]);
        } else if (cur && lastName) {
          cur[lastName] = (cur[lastName] || '') + ' ' + line.trim();
        }
      }
    });
    if (cur) rows.push(cur);
    return seq ? rows : (rows.length === 1 ? [rows[0]] : rows);
  }

  /* ---------------- Markdown 表格 ---------------- */

  function markdownToRows(text) {
    var lines = text.split(/\r?\n/).filter(function (l) { return /\|/.test(l) && l.trim(); });
    var matrix = lines.map(function (l) {
      return l.trim().replace(/^\||\|$/g, '').split('|').map(function (c) { return c.trim(); });
    }).filter(function (r, i) {
      return !(i === 1 && r.every(function (c) { return /^:?-{2,}:?$/.test(c); }));
    });
    return matrixToRows(matrix);
  }

  /* ---------------- 纯文本 / 日志 ---------------- */

  function textToRows(text) {
    var lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(function (l) { return l.trim(); });
    return lines.slice(0, C.maxRows).map(function (l, i) {
      return { 行号: i + 1, 内容: U.truncate(l, 160), 字符数: l.length };
    });
  }

  /* ---------------- Excel / ODS（SheetJS） ---------------- */

  function sheetToRows(ws) {
    if (!ws) return [];
    var matrix = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true, blankrows: false, dateNF: 'yyyy-mm-dd' });
    return matrixToRows(matrix);
  }

  function readWorkbook(buffer) {
    if (!window.XLSX) throw new Error('Excel 解析库未加载');
    return window.XLSX.read(buffer, { type: 'array', cellDates: true, dense: false });
  }

  /* ---------------- 统一入口 ---------------- */

  function makeResult(name, rows, sourceType, meta) {
    rows = (rows || []).filter(function (r) { return r && typeof r === 'object'; });
    if (!rows.length) throw new Error('未从文件中解析出有效数据行');
    // 补齐所有列，避免图表取列时缺失
    var keys = [];
    var seen = {};
    rows.forEach(function (r) {
      Object.keys(r).forEach(function (k) { if (!seen[k]) { seen[k] = 1; keys.push(k); } });
    });
    if (keys.length > 60) keys = keys.slice(0, 60);
    rows = rows.slice(0, C.maxRows).map(function (r) {
      var o = {};
      keys.forEach(function (k) { o[k] = r[k] === undefined ? null : r[k]; });
      return o;
    });
    return { name: name, rows: rows, sourceType: sourceType, meta: meta || {} };
  }

  P.register = function (ext, fn) { P.registry[ext.toLowerCase()] = fn; return P; };
  P.supported = function () { return C.supported.slice().concat(Object.keys(P.registry)); };

  P.parseText = function (text, name) {
    name = name || '粘贴数据';
    var trimmed = text.replace(/^\uFEFF/, '').trim();
    if (!trimmed) throw new Error('内容为空');
    if (/^[[{]/.test(trimmed)) {
      try { return makeResult(name, jsonToRows(JSON.parse(trimmed)), 'JSON', {}); }
      catch (e) { /* 继续按文本处理 */ }
    }
    if (/^\s*</.test(trimmed) && /<\/[^>]+>/.test(trimmed)) {
      return makeResult(name, xmlToRows(trimmed), 'XML', {});
    }
    if (/\|/.test(trimmed.split(/\r?\n/)[0]) && /^\s*\|?[\s:|-]+\|/.test(trimmed.split(/\r?\n/)[1] || '')) {
      return makeResult(name, markdownToRows(trimmed), 'Markdown', {});
    }
    var d = detectDelimiter(trimmed);
    if (d) return makeResult(name, matrixToRows(parseDelimited(trimmed, d)), 'CSV/TSV', { delimiter: d === '\t' ? 'TAB' : d });
    return makeResult(name, textToRows(trimmed), 'TEXT', {});
  };

  /** 解析单个 File，返回 Promise<result>；Excel 会附带 workbook 以便切换工作表 */
  P.parseFile = function (file) {
    var ext = ('.' + (file.name.split('.').pop() || '')).toLowerCase();
    if (P.registry[ext]) return Promise.resolve(P.registry[ext](file));

    if (['.xlsx', '.xlsm', '.xls', '.xlsb', '.ods', '.csv', '.tsv'].indexOf(ext) >= 0 && window.XLSX) {
      return U.readFile(file, 'buffer').then(function (buf) {
        var wb = readWorkbook(buf);
        var sheetNames = wb.SheetNames;
        var ws = wb.Sheets[sheetNames[0]];
        var rows = sheetToRows(ws);
        var res = makeResult(file.name, rows, ext.replace('.', '').toUpperCase(), { workbook: wb, sheetNames: sheetNames, sheet: sheetNames[0] });
        return res;
      });
    }

    return U.readFile(file, 'text').then(function (text) {
      if (ext === '.json' || ext === '.geojson') {
        return makeResult(file.name, jsonToRows(JSON.parse(text.replace(/^\uFEFF/, ''))), 'JSON', {});
      }
      if (ext === '.xml') return makeResult(file.name, xmlToRows(text), 'XML', {});
      if (ext === '.yaml' || ext === '.yml') return makeResult(file.name, yamlToRows(text), 'YAML', {});
      if (ext === '.md' || ext === '.markdown') return makeResult(file.name, markdownToRows(text), 'Markdown', {});
      if (ext === '.csv' || ext === '.tsv' || ext === '.txt' || ext === '.log') {
        var d = ext === '.tsv' ? '\t' : (ext === '.csv' ? ',' : detectDelimiter(text));
        if (d) return makeResult(file.name, matrixToRows(parseDelimited(text, d)), ext.replace('.', '').toUpperCase(), { delimiter: d === '\t' ? 'TAB' : d });
        return makeResult(file.name, textToRows(text), 'TEXT', {});
      }
      return P.parseText(text, file.name);
    });
  };

  /** 切换 Excel 工作表（供 UI 调用） */
  P.fromWorkbookSheet = function (result, sheetName) {
    var wb = result.meta && result.meta.workbook;
    if (!wb || !wb.Sheets[sheetName]) throw new Error('工作表不存在');
    return makeResult(result.name + ' · ' + sheetName, sheetToRows(wb.Sheets[sheetName]), result.sourceType,
      { workbook: wb, sheetNames: result.meta.sheetNames, sheet: sheetName });
  };

  /* ---------------- 内置演示数据 ---------------- */
  P.demo = function () {
    var regions = ['华东', '华南', '华北', '西南', '华中', '东北'];
    var products = ['智能屏', '传感器', '网关', '控制器', '云服务'];
    var channels = ['直营', '经销', '线上', '海外'];
    var rows = [];
    for (var i = 0; i < 96; i++) {
      var month = 1 + (i % 12);
      var region = regions[(i * 7 + 3) % regions.length];
      var product = products[(i * 3 + 1) % products.length];
      var channel = channels[(i * 5 + 2) % channels.length];
      var base = 40 + products.indexOf(product) * 26 + regions.indexOf(region) * 9;
      var sales = Math.round(base * (0.75 + 0.5 * Math.sin(i / 4 + 1)) + month * 7 + (i % 7) * 6);
      rows.push({
        日期: '2025-' + String(month).padStart(2, '0') + '-' + String(1 + (i % 28)).padStart(2, '0'),
        月份: month + '月',
        地区: region,
        产品线: product,
        渠道: channel,
        销售额: sales,
        订单数: Math.round(sales / 6 + (i % 11)),
        利润率: Math.round((8 + 14 * Math.abs(Math.sin(i / 5)) + (i % 5)) * 100) / 100,
        满意度: Math.round((72 + 22 * Math.abs(Math.cos(i / 6))) * 100) / 100,
        退货数: i % 9
      });
    }
    return makeResult('示例 · 2025 销售数据', rows, 'DEMO', { demo: true });
  };

  P.matrixToRows = matrixToRows;
  NS.Parsers = P;
})(window.DataCube);
