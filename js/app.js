/* Data Cube · 应用编排层 */
(function (NS) {
  'use strict';
  var U = NS.Utils, C = NS.CONFIG, bus = NS.bus;
  var $ = function (id) { return document.getElementById(id); };

  var App = {
    datasets: [],
    selectedId: null,
    mode: 'single',
    chartAlpha: C.cube.chartAlpha,
    glassAlpha: C.cube.glassAlpha
  };

  /* ---------------- 提示 ---------------- */
  var toastTimer;
  App.toast = function (msg, isErr) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'toast show' + (isErr ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = 'toast'; }, isErr ? 4200 : 2600);
  };

  /* ---------------- 数据集 ---------------- */
  function buildDataset(result) {
    return {
      id: U.uid('ds'),
      name: result.name,
      sourceType: result.sourceType,
      rows: result.rows,
      columns: NS.Analyzer.profile(result.rows),
      meta: result.meta || {},
      views: [],
      createdAt: Date.now()
    };
  }

  App.addDataset = function (result, opts) {
    opts = opts || {};
    var ds = buildDataset(result);
    ds.views = NS.Analyzer.buildViews(ds);
    App.datasets.unshift(ds);
    if (App.datasets.length > 12) App.datasets.pop();
    if (!opts.keepSelection) App.selectedId = ds.id;
    NS.API.saveDataset(ds);
    App.renderDatasetList();
    App.applyViews();
    App.renderTable();
    bus.emit('dataset:imported', { dataset: ds });
    return ds;
  };

  App.selected = function () {
    return App.datasets.filter(function (d) { return d.id === App.selectedId; })[0] || App.datasets[0] || null;
  };

  App.removeDataset = function (id) {
    App.datasets = App.datasets.filter(function (d) { return d.id !== id; });
    NS.API.deleteDataset(id);
    if (App.selectedId === id) App.selectedId = App.datasets.length ? App.datasets[0].id : null;
    App.renderDatasetList();
    App.applyViews();
    App.renderTable();
    bus.emit('dataset:removed', { id: id });
  };

  /* ---------------- 六面视图 ---------------- */
  App.applyViews = function () {
    var views = [];
    if (App.mode === 'multi') {
      var n = Math.min(6, App.datasets.length), k;
      for (k = 0; k < n; k++) views.push(NS.Analyzer.heroView(App.datasets[k], k));
      // 文件不足 6 个时，其余面用当前数据集的其它视图补齐，避免出现空白面
      var filler = App.selected() ? App.selected().views : [];
      for (k = n; k < 6; k++) views.push(filler.length ? filler[(k - n + 1) % filler.length] : null);
    } else {
      var ds = App.selected();
      views = ds ? ds.views.slice(0, 6) : [];
      while (views.length < 6) views.push(null);
    }
    App.cube.setViews(views);
    var ds2 = App.selected();
    $('dataStatus').textContent = ds2 ? U.truncate(ds2.name, 18) + ' · ' + ds2.rows.length + ' 行' : '暂无数据集';
    App.syncFocus(App.cube.frontIndex());
    App.renderSheetRow();
    bus.emit('views:updated', { mode: App.mode, count: views.filter(Boolean).length });
  };

  App.setMode = function (mode) {
    App.mode = mode === 'multi' ? 'multi' : 'single';
    Array.prototype.forEach.call(document.querySelectorAll('#modeRow .seg'), function (b) {
      b.classList.toggle('seg-on', b.dataset.mode === App.mode);
    });
    App.applyViews();
    App.toast(App.mode === 'multi' ? '多文件分面：每个面展示一个文件' : '单文件六维：一个文件生成六种图表');
  };

  /* ---------------- 面聚焦详情 ---------------- */
  App.syncFocus = function (index, force) {
    if (index == null || index < 0) index = 0;
    var view = App.cube.faces[index] && App.cube.faces[index].view;
    // 旋转时节流的面变化事件可能重复落在同一面，命中缓存直接跳过重型重绘
    var key = index + '|' + App.chartAlpha.toFixed(3);
    if (!force && App._focusKey && App._focusKey.key === key && App._focusKey.view === view) return;
    App._focusKey = { key: key, view: view };
    var meta = C.faces[index];
    $('focusFaceName').textContent = view ? view.title : meta.label;
    $('focusChartType').textContent = view ? (view.type || '').toUpperCase() : '—';
    Array.prototype.forEach.call(document.querySelectorAll('#faceNav .face-btn'), function (b) {
      b.classList.toggle('on', +b.dataset.index === index);
    });
    $('detailTag').textContent = view ? (view.tag || '') : '—';
    $('detailTitle').textContent = view ? view.title : '等待数据';
    $('detailSub').textContent = view ? (view.subtitle || '') + ' · ' + (view.rowCount || 0) + ' 行' : '导入文件后自动生成';
    $('detailStats').innerHTML = view ? (view.stats || []).map(function (s) {
      return '<div class="ds-stat"><b>' + U.esc(s.value) + '</b><i>' + U.esc(s.label) + '</i></div>';
    }).join('') : '';
    requestAnimationFrame(function () {
      var cv = $('detailCanvas');
      if (!view) { var c = cv.getContext('2d'); c.clearRect(0, 0, cv.width, cv.height); return; }
      NS.Charts.render(cv, view, { alpha: App.chartAlpha });
    });
    bus.emit('face:focused', { index: index, view: view });
  };

  /* ---------------- 列表 / 表格 ---------------- */
  App.renderDatasetList = function () {
    var box = $('datasetList');
    if (!App.datasets.length) { box.innerHTML = '<div class="dz-sub" style="text-align:center;padding:6px">暂无数据集，拖拽文件导入</div>'; return; }
    box.innerHTML = App.datasets.map(function (d) {
      return '<div class="ds-item' + (d.id === App.selectedId ? ' on' : '') + '" data-id="' + d.id + '">' +
        '<span class="ds-ico">◈</span><span class="ds-name" title="' + U.esc(d.name) + '">' + U.esc(U.truncate(d.name, 24)) + '</span>' +
        '<span class="ds-meta">' + d.rows.length + '×' + d.columns.length + '</span>' +
        '<button class="ds-del" data-del="' + d.id + '" title="移除">×</button></div>';
    }).join('');
  };

  App.renderTable = function () {
    var ds = App.selected(), table = $('dataTable');
    if (!ds) { $('tableMeta').textContent = '—'; table.innerHTML = ''; return; }
    var cols = ds.columns.slice(0, 12);
    $('tableMeta').textContent = ds.rows.length + ' 行 × ' + ds.columns.length + ' 列 · ' +
      ds.columns.map(function (c) { return c.name + ':' + ({ numeric: '数值', temporal: '时间', categorical: '类别', boolean: '布尔' }[c.type]); }).slice(0, 8).join(' / ');
    var head = '<thead><tr>' + cols.map(function (c) { return '<th title="' + U.esc(c.name) + '">' + U.esc(U.truncate(c.name, 12)) + '</th>'; }).join('') + '</tr></thead>';
    var body = '<tbody>' + ds.rows.slice(0, C.previewRows).map(function (r) {
      return '<tr>' + cols.map(function (c) {
        var cls = c.type === 'numeric' ? 'tip-num' : c.type === 'temporal' ? 'tip-time' : 'tip-cat';
        return '<td class="' + cls + '" title="' + U.esc(U.fmtValue(r[c.name])) + '">' + U.esc(U.fmtValue(r[c.name])) + '</td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody>';
    table.innerHTML = head + body;
  };

  App.renderSheetRow = function () {
    var ds = App.selected(), row = $('sheetRow'), sel = $('sheetSelect');
    var names = ds && ds.meta && ds.meta.sheetNames;
    if (!names || names.length < 2) { row.hidden = true; return; }
    row.hidden = false;
    sel.innerHTML = names.map(function (n) { return '<option value="' + U.esc(n) + '"' + (n === ds.meta.sheet ? ' selected' : '') + '>' + U.esc(n) + '</option>'; }).join('');
  };

  App.switchSheet = function (name) {
    var ds = App.selected();
    try {
      var res = NS.Parsers.fromWorkbookSheet({ name: ds.name, sourceType: ds.sourceType, meta: ds.meta }, name);
      var idx = App.datasets.indexOf(ds);
      var next = buildDataset(res);
      next.id = ds.id;
      next.views = NS.Analyzer.buildViews(next);
      App.datasets[idx] = next;
      App.applyViews(); App.renderTable();
      App.toast('已切换到工作表：' + name);
    } catch (e) { App.toast(e.message, true); }
  };

  /* ---------------- 导入 ---------------- */
  var importBusy = false;
  App.importFiles = function (files) {
    var list = Array.prototype.slice.call(files || []).filter(Boolean);
    if (!list.length) return;
    if (importBusy) { App.toast('正在解析上一批文件，请稍候…'); return; }
    importBusy = true;
    App.toast('正在解析 ' + list.length + ' 个文件…');
    var ok = 0, fail = [];
    var chain = Promise.resolve();
    list.forEach(function (file) {
      chain = chain.then(function () {
        return NS.API.uploadFile(file).then(function (res) {
          App.addDataset(res);
          ok++;
        }).catch(function (e) {
          fail.push(file.name + '：' + e.message);
        });
      });
    });
    chain.then(function () {
      importBusy = false;
      if (ok) {
        App.renderDatasetList(); App.applyViews(); App.renderTable();
        App.toast('已导入 ' + ok + ' 个数据集' + (fail.length ? '，' + fail.length + ' 个失败' : '') + '，六面图表已更新');
        if (App.mode === 'single') App.cube.focus(0);
      }
      if (fail.length) App.toast(fail.slice(0, 2).join(' | '), true);
    });
  };

  App.importText = function (text) {
    try {
      var res = NS.Parsers.parseText(text, '粘贴数据 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }));
      App.addDataset(res);
      App.applyViews(); App.renderTable();
      App.toast('粘贴内容已解析：' + res.rows.length + ' 行 / ' + Object.keys(res.rows[0]).length + ' 列');
      App.cube.focus(0);
    } catch (e) { App.toast('解析失败：' + e.message, true); }
  };

  /* ---------------- 交互绑定 ---------------- */
  function bind() {
    $('fileInput').setAttribute('accept', C.supported.join(',') + ',.numbers,.sql');
    $('formatChips').innerHTML = C.supported.map(function (s) { return '<span class="chip">' + U.esc(s.toUpperCase().replace('.', '')) + '</span>'; }).join('');

    $('faceNav').innerHTML = C.faces.map(function (f, i) {
      return '<button class="face-btn" data-index="' + i + '" type="button"><span>' + String(i + 1).padStart(2, '0') + '</span>' + U.esc(f.label) + '</button>';
    }).join('');

    $('fileInput').addEventListener('change', function (e) { App.importFiles(e.target.files); e.target.value = ''; });

    // 全局拖拽
    var dragDepth = 0;
    function showDrop(on) { $('globalDrop').classList.toggle('show', on); $('dropzone').classList.toggle('hover', on); }
    window.addEventListener('dragenter', function (e) {
      if (!e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') < 0) return;
      e.preventDefault(); dragDepth++; showDrop(true);
    });
    window.addEventListener('dragover', function (e) { e.preventDefault(); });
    window.addEventListener('dragleave', function (e) {
      e.preventDefault(); dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) showDrop(false);
    });
    window.addEventListener('drop', function (e) {
      e.preventDefault(); dragDepth = 0; showDrop(false);
      if (e.dataTransfer && e.dataTransfer.files.length) App.importFiles(e.dataTransfer.files);
    });

    $('btnParseText').addEventListener('click', function () {
      var v = $('pasteArea').value.trim();
      if (!v) { App.toast('请先粘贴内容', true); return; }
      App.importText(v);
    });

    $('datasetList').addEventListener('click', function (e) {
      var del = e.target.closest('[data-del]');
      if (del) { App.removeDataset(del.dataset.del); return; }
      var item = e.target.closest('.ds-item');
      if (item) {
        App.selectedId = item.dataset.id;
        App.renderDatasetList(); App.applyViews(); App.renderTable();
        App.toast('已切换数据集：' + U.truncate(App.selected().name, 20));
      }
    });

    $('faceNav').addEventListener('click', function (e) {
      var b = e.target.closest('.face-btn');
      if (b) App.cube.focus(+b.dataset.index);
    });

    $('btnAuto').addEventListener('click', function () { App.cube.setAutoRotate(!App.cube.auto); });
    $('btnReset').addEventListener('click', function () { App.cube.reset(); App.toast('视角已复位'); });
    $('btnExport').addEventListener('click', function () {
      var i = App.cube.frontIndex(), f = App.cube.faces[i];
      if (!f || !f.view) { App.toast('当前面没有可导出的图表', true); return; }
      NS.API.exportChart(App.selected() ? App.selected().id : 'none', i, f.canvas).then(function (url) {
        if (!url) { App.toast('导出失败', true); return; }
        U.download('data-cube-face-' + (i + 1) + '.png', url);
        App.toast('已导出第 ' + (i + 1) + ' 面 PNG');
      });
    });

    $('glassRange').addEventListener('input', function (e) {
      App.glassAlpha = +e.target.value / 100;
      App.cube.setGlassAlpha(App.glassAlpha);
      $('glassVal').textContent = e.target.value + '%';
      $('opacityInfo').textContent = '本体 ' + e.target.value + '% · 图表 ' + Math.round(App.chartAlpha * 100) + '%';
    });
    // 滑块拖动会高频触发 input：合并到 rAF，一帧最多重绘一次 6 面 + 详情
    var alphaRaf = null;
    $('chartRange').addEventListener('input', function (e) {
      App.chartAlpha = +e.target.value / 100;
      $('chartVal').textContent = e.target.value + '%';
      $('opacityInfo').textContent = '本体 ' + Math.round(App.glassAlpha * 100) + '% · 图表 ' + e.target.value + '%';
      if (alphaRaf) return;
      alphaRaf = requestAnimationFrame(function () {
        alphaRaf = null;
        App.cube.setChartAlpha(App.chartAlpha);
        App.syncFocus(App.cube.frontIndex(), true);
      });
    });

    $('modeRow').addEventListener('click', function (e) {
      var b = e.target.closest('.seg');
      if (b) App.setMode(b.dataset.mode);
    });
    $('sheetSelect').addEventListener('change', function (e) { App.switchSheet(e.target.value); });

    var wheelHint = false;
    bus.on('cube:zoomblocked', function () {
      if (wheelHint) return; wheelHint = true;
      App.toast('缩放已锁定 · 视角固定，拖拽可任意旋转');
      setTimeout(function () { wheelHint = false; }, 4000);
    });
    bus.on('cube:focuschange', function (p) { App.syncFocus(p.index); });
    bus.on('cube:autorotate', function (on) {
      var b = $('btnAuto');
      b.classList.toggle('btn-on', on);
      b.textContent = on ? '自动旋转' : '已暂停';
    });
    bus.on('api:ready', function (cfg) {
      $('apiStatus').textContent = 'API · ' + (cfg.enabled ? 'REMOTE' : 'LOCAL');
    });
    window.addEventListener('resize', U.debounce(function () { App.syncFocus(App.cube.frontIndex(), true); }, 120));
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    App.cube = new NS.Cube($('scene'));
    App.cube.setGlassAlpha(App.glassAlpha);
    App.cube.setChartAlpha(App.chartAlpha);
    bind();

    // 内置演示数据，打开即可看到六个面的效果
    var demo = NS.Parsers.demo();
    App.addDataset(demo);
    App.applyViews();
    App.renderTable();
    App.syncFocus(App.cube.frontIndex());

    NS.API.bootstrap().then(function () { $('apiStatus').textContent = 'API · ' + (NS.API.config.enabled ? 'REMOTE' : 'LOCAL'); });
    bus.emit('app:ready', App);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  NS.app = App;
  NS.hooks = bus;
})(window.DataCube);
