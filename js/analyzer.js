/* Data Cube · 数据画像与图表编排
 * 把任意结构化数据自动编排成 6 个视图，对应魔方 6 个面。
 */
(function (NS) {
  'use strict';
  var U = NS.Utils, C = NS.CONFIG;
  var A = {};

  /* ---------------- 列类型推断 ---------------- */
  A.profile = function (rows) {
    if (!rows || !rows.length) return [];
    var names = Object.keys(rows[0]);
    return names.map(function (name) {
      var vals = rows.map(function (r) { return r[name]; }).filter(function (v) { return v !== null && v !== undefined && v !== ''; });
      var sample = vals.slice(0, 300);
      var numCount = 0, dateCount = 0, boolCount = 0;
      sample.forEach(function (v) {
        if (U.parseNumber(v) !== null) numCount++;
        if (U.parseDate(v) !== null) dateCount++;
        if (/^(true|false|yes|no|是|否|有|无|0|1)$/i.test(String(v).trim())) boolCount++;
      });
      var n = Math.max(1, sample.length);
      var type = 'categorical';
      if (boolCount / n > 0.9 && sample.length >= 3) type = 'boolean';
      else if (numCount / n > 0.85) type = 'numeric';
      else if (dateCount / n > 0.8) type = 'temporal';

      var nums = (type === 'numeric') ? vals.map(U.parseNumber).filter(function (x) { return x !== null; }) : [];
      return {
        name: name,
        type: type,
        unique: new Set(vals.map(function (v) { return String(v); })).size,
        missing: rows.length - vals.length,
        min: nums.length ? Math.min.apply(null, nums) : null,
        max: nums.length ? Math.max.apply(null, nums) : null,
        mean: nums.length ? U.mean(nums) : null,
        samples: sample.slice(0, 3)
      };
    });
  };

  /* ---------------- 聚合工具 ---------------- */
  function countBy(rows, col, topN) {
    var m = new Map();
    rows.forEach(function (r) {
      var k = r[col] === null || r[col] === undefined || r[col] === '' ? '（空）' : U.truncate(r[col], 18);
      m.set(k, (m.get(k) || 0) + 1);
    });
    var arr = Array.from(m.entries()).map(function (e) { return { label: e[0], value: e[1] }; })
      .sort(function (a, b) { return b.value - a.value; });
    if (topN && arr.length > topN) {
      var rest = arr.slice(topN - 1).reduce(function (s, x) { return s + x.value; }, 0);
      arr = arr.slice(0, topN - 1).concat([{ label: '其他', value: rest }]);
    }
    return arr;
  }

  function groupAgg(rows, catCol, numCols, topN) {
    var groups = new Map();
    rows.forEach(function (r) {
      var k = r[catCol] == null || r[catCol] === '' ? '（空）' : U.truncate(r[catCol], 14);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    });
    var arr = Array.from(groups.entries()).map(function (e) {
      return {
        label: e[0],
        values: numCols.map(function (c) {
          var nums = e[1].map(function (r) { return U.parseNumber(r[c]); }).filter(function (x) { return x !== null; });
          return nums.length ? U.mean(nums) : 0;
        }),
        count: e[1].length
      };
    }).sort(function (a, b) { return b.values[0] - a.values[0]; });
    return arr.slice(0, topN || 6);
  }

  function histogram(rows, col, bins) {
    var nums = rows.map(function (r) { return U.parseNumber(r[col]); }).filter(function (x) { return x !== null; });
    if (!nums.length) return [];
    var min = Math.min.apply(null, nums), max = Math.max.apply(null, nums);
    if (max === min) max = min + 1;
    var b = bins || 9, step = (max - min) / b;
    var out = [];
    for (var i = 0; i < b; i++) {
      var lo = min + i * step, hi = lo + step;
      out.push({
        label: U.fmtNumber(lo, 1) + '~' + U.fmtNumber(hi, 1),
        value: nums.filter(function (v) { return v >= lo && (i === b - 1 ? v <= hi : v < hi); }).length
      });
    }
    return out;
  }

  function seriesOver(rows, timeCol, numCols, maxPoints) {
    var pairs;
    if (timeCol) {
      var m = new Map();
      rows.forEach(function (r) {
        var d = U.parseDate(r[timeCol]);
        var key = d ? d.toISOString().slice(0, 10) : U.truncate(r[timeCol], 12);
        if (!m.has(key)) m.set(key, []);
        m.get(key).push(r);
      });
      pairs = Array.from(m.entries()).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; })
        .map(function (e) {
          return {
            label: e[0].slice(5),
            values: numCols.map(function (c) {
              return U.mean(e[1].map(function (r) { return U.parseNumber(r[c]); }).filter(function (x) { return x !== null; }));
            })
          };
        });
    } else {
      pairs = rows.map(function (r, i) {
        return { label: String(i + 1), values: numCols.map(function (c) { return U.parseNumber(r[c]) || 0; }) };
      });
    }
    if (pairs.length > (maxPoints || 36)) {
      var chunk = Math.ceil(pairs.length / (maxPoints || 36)), out = [];
      for (var i = 0; i < pairs.length; i += chunk) {
        var seg = pairs.slice(i, i + chunk);
        out.push({
          label: seg[0].label,
          values: numCols.map(function (_, k) { return U.mean(seg.map(function (p) { return p.values[k] || 0; })); })
        });
      }
      pairs = out;
    }
    return pairs;
  }

  function corr(xs, ys) {
    var n = Math.min(xs.length, ys.length);
    if (n < 3) return 0;
    var mx = U.mean(xs), my = U.mean(ys), sxy = 0, sxx = 0, syy = 0;
    for (var i = 0; i < n; i++) {
      var a = xs[i] - mx, b = ys[i] - my;
      sxy += a * b; sxx += a * a; syy += b * b;
    }
    return (sxx && syy) ? sxy / Math.sqrt(sxx * syy) : 0;
  }

  function colors(n) {
    return Array.from({ length: n }, function (_, i) { return U.colorAt(i); });
  }

  function stat(label, value) { return { label: label, value: value }; }

  /* ---------------- 六面视图编排 ---------------- */
  A.buildViews = function (dataset) {
    var rows = dataset.rows, cols = dataset.columns || A.profile(rows);
    var numeric = cols.filter(function (c) { return c.type === 'numeric'; }).map(function (c) { return c.name; });
    var temporal = cols.filter(function (c) { return c.type === 'temporal'; }).map(function (c) { return c.name; });
    var cats = cols.filter(function (c) { return c.type === 'categorical' || c.type === 'boolean'; });
    var catCols = cats.filter(function (c) { return c.unique >= 2 && c.unique <= Math.min(60, rows.length); })
      .sort(function (a, b) { return a.unique - b.unique; }).map(function (c) { return c.name; });
    var cat = catCols[0] || (cats[0] && cats[0].name) || cols[0].name;
    var cat2 = catCols[1] || cat;
    var num = numeric[0] || null;
    var num2 = numeric[1] || null;
    var time = temporal[0] || null;
    var short = U.truncate(dataset.name.replace(/\.[^.]+$/, ''), 22);
    var views = [];

    /* ① 分布 */
    (function () {
      var data = cat ? countBy(rows, cat, 9) : (num ? histogram(rows, num, 9) : []);
      if (!data.length) data = [{ label: '无数据', value: rows.length }];
      var long = U.mean(data.map(function (d) { return d.label.length; })) > 6;
      views.push({
        type: long ? 'hbar' : 'bar',
        title: cat ? '分类分布' : '数值分布',
        subtitle: (cat || num || '字段') + ' · TOP ' + data.length,
        tag: 'DISTRIBUTION',
        labels: data.map(function (d) { return d.label; }),
        series: [{ name: '数量', values: data.map(function (d) { return d.value; }), colors: colors(data.length) }],
        stats: [stat('类别', data.length), stat('峰值', U.fmtNumber(Math.max.apply(null, data.map(function (d) { return d.value; })))), stat('样本', rows.length)]
      });
    })();

    /* ② 趋势 */
    (function () {
      var numCols = num ? (num2 ? [num, num2] : [num]) : [];
      var pairs = numCols.length ? seriesOver(rows, time, numCols, 36)
        : rows.slice(0, 36).map(function (_, i) { return { label: String(i + 1), values: [1] }; });
      var s = numCols.map(function (c, k) {
        return { name: U.truncate(c, 12), values: pairs.map(function (p) { return p.values[k] || 0; }), color: U.colorAt(k + 3) };
      });
      var first = s[0] ? s[0].values : [];
      views.push({
        type: s.length > 1 ? 'line' : 'area',
        title: time ? '时间趋势' : '序列趋势',
        subtitle: (time || '行序') + ' × ' + (num || '记录数'),
        tag: 'TREND',
        labels: pairs.map(function (p) { return p.label; }),
        series: s,
        stats: [stat('峰值', U.fmtNumber(first.length ? Math.max.apply(null, first) : 0)),
                stat('均值', U.fmtNumber(U.mean(first))), stat('点数', pairs.length)]
      });
    })();

    /* ③ 构成占比 */
    (function () {
      var data = cat ? countBy(rows, cat, 7) : (num ? histogram(rows, num, 6) : [{ label: '全部', value: rows.length }]);
      var total = U.sum(data.map(function (d) { return d.value; })) || 1;
      views.push({
        type: 'donut',
        title: '构成占比',
        subtitle: cat || (num + ' 分箱') || '记录',
        tag: 'COMPOSITION',
        labels: data.map(function (d) { return d.label; }),
        series: [{ name: '占比', values: data.map(function (d) { return d.value; }), colors: colors(data.length) }],
        stats: [stat('最大占比', Math.round(Math.max.apply(null, data.map(function (d) { return d.value; })) / total * 100) + '%'),
                stat('分组', data.length), stat('总量', U.fmtNumber(total))]
      });
    })();

    /* ④ 相关关系：多数值列给相关矩阵，否则散点 / 条形 */
    (function () {
      if (numeric.length >= 4) {
        var nc = numeric.slice(0, 6);
        var mat = nc.map(function (a) {
          return nc.map(function (b) {
            return corr(rows.map(function (r) { return U.parseNumber(r[a]) || 0; }), rows.map(function (r) { return U.parseNumber(r[b]) || 0; }));
          });
        });
        views.push({
          type: 'heatmap', title: '相关性矩阵', subtitle: nc.length + ' 个数值字段', tag: 'CORRELATION',
          labels: nc.map(function (c) { return U.truncate(c, 8); }), matrix: mat,
          series: [], stats: [stat('字段', nc.length), stat('最强', '对角'), stat('方法', 'Pearson')]
        });
      } else if (num && num2) {
        var pts = rows.slice(0, 260).map(function (r, i) {
          return { x: U.parseNumber(r[num]) || 0, y: U.parseNumber(r[num2]) || 0, label: r[cat] == null ? '' : U.truncate(r[cat], 10), ci: i % 8 };
        }).filter(function (p) { return isFinite(p.x) && isFinite(p.y); });
        var r = corr(pts.map(function (p) { return p.x; }), pts.map(function (p) { return p.y; }));
        views.push({
          type: 'scatter', title: '相关散布', subtitle: U.truncate(num, 10) + ' × ' + U.truncate(num2, 10), tag: 'CORRELATION',
          labels: [], series: [], points: pts, xLabel: U.truncate(num, 12), yLabel: U.truncate(num2, 12), r: r,
          stats: [stat('r', r.toFixed(3)), stat('点数', pts.length), stat('强度', Math.abs(r) > 0.7 ? '强' : Math.abs(r) > 0.35 ? '中' : '弱')]
        });
      } else {
        var d = countBy(rows, cat2, 8);
        views.push({
          type: 'hbar', title: '字段对比', subtitle: cat2, tag: 'CORRELATION',
          labels: d.map(function (x) { return x.label; }),
          series: [{ name: '数量', values: d.map(function (x) { return x.value; }), colors: colors(d.length) }],
          stats: [stat('类别', d.length), stat('总量', U.fmtNumber(U.sum(d.map(function (x) { return x.value; })))), stat('字段', cols.length)]
        });
      }
    })();

    /* ⑤ 分组对比 */
    (function () {
      if (cat && num) {
        var nc = numeric.slice(0, 3);
        var g = groupAgg(rows, cat, nc, 6);
        views.push({
          type: 'groupbar', title: '分组对比', subtitle: cat + ' × ' + nc.length + ' 项均值', tag: 'COMPARISON',
          labels: g.map(function (x) { return x.label; }),
          series: nc.map(function (c, k) {
            return { name: U.truncate(c, 10), values: g.map(function (x) { return x.values[k]; }), color: U.colorAt(k) };
          }),
          stats: [stat('分组', g.length), stat('指标', nc.length), stat('最高', g.length ? U.truncate(g[0].label, 8) : '—')]
        });
      } else {
        var d2 = countBy(rows, cat, 7);
        views.push({
          type: 'hbar', title: '分组对比', subtitle: cat, tag: 'COMPARISON',
          labels: d2.map(function (x) { return x.label; }),
          series: [{ name: '数量', values: d2.map(function (x) { return x.value; }), colors: colors(d2.length) }],
          stats: [stat('分组', d2.length), stat('样本', rows.length), stat('字段', cols.length)]
        });
      }
    })();

    /* ⑥ 数据画像 */
    (function () {
      var axes, vals;
      if (numeric.length >= 2) {
        var nc = numeric.slice(0, 6);
        axes = nc.map(function (c) { return U.truncate(c, 9); });
        var means = nc.map(function (c) { return Math.abs(U.mean(rows.map(function (r) { return U.parseNumber(r[c]) || 0; }))); });
        var mx = Math.max.apply(null, means) || 1;
        vals = means.map(function (v) { return v / mx * 100; });
      } else {
        var d3 = countBy(rows, cat, 6);
        axes = d3.map(function (x) { return U.truncate(x.label, 9); });
        var mv = Math.max.apply(null, d3.map(function (x) { return x.value; })) || 1;
        vals = d3.map(function (x) { return x.value / mv * 100; });
      }
      var missing = cols.reduce(function (s, c) { return s + c.missing; }, 0);
      var totalCells = rows.length * cols.length || 1;
      views.push({
        type: 'radar', title: '数据画像', subtitle: short, tag: 'PROFILE',
        labels: axes, series: [{ name: '相对强度', values: vals, colors: colors(axes.length) }],
        stats: [stat('行数', U.fmtNumber(rows.length)), stat('列数', cols.length),
                stat('缺失率', (missing / totalCells * 100).toFixed(1) + '%')]
      });
    })();

    views.forEach(function (v, i) {
      v.id = 'view_' + i;
      v.faceIndex = i;
      v.datasetName = short;
      v.rowCount = rows.length;
    });
    return views;
  };

  /** 多文件分面模式：给每个数据集挑一个最有代表性的图 */
  A.heroView = function (dataset, i) {
    var views = A.buildViews(dataset);
    var order = [2, 1, 0, 4, 3, 5];
    var v = JSON.parse(JSON.stringify(views[order[i % 6]]));
    v.title = U.truncate(dataset.name.replace(/\.[^.]+$/, ''), 16);
    v.subtitle = v.tag + ' · ' + dataset.rows.length + ' 行';
    v.faceIndex = i;
    return v;
  };

  A.countBy = countBy;
  A.groupAgg = groupAgg;
  A.histogram = histogram;
  NS.Analyzer = A;
})(window.DataCube);
