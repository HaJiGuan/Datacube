/* Data Cube · 上线预留端口（前后端适配层）
 *
 * 现在：enabled=false，全部走本地实现（浏览器内解析 / 内存数据集 / 本地渲染）。
 * 上线：把 CONFIG.api.enabled 改为 true、baseURL 指向后端，或由后端 GET /api/config 下发配置。
 *       server.js 已给出同名 REST 路由桩（返回 501），接上数据库 / 对象存储即可。
 *
 * 前端业务代码只调用 NS.API.*，不直接 fetch，因此切换后端无需改动其它模块。
 */
(function (NS) {
  'use strict';
  var U = NS.Utils, C = NS.CONFIG;
  var STORE_KEY = 'datacube.datasets.v1';

  var API = {
    config: Object.assign({}, C.api),
    _memory: [],

    configure: function (patch) {
      Object.assign(this.config, patch || {});
      NS.bus.emit('api:configured', this.config);
      return this.config;
    },

    /** 统一请求：超时、错误、CORS、可替换鉴权头 */
    request: function (path, options) {
      var self = this;
      var cfg = this.config;
      var url = path.indexOf('http') === 0 ? path : (cfg.baseURL || '') + path;
      var opt = Object.assign({ method: 'GET', headers: { 'Accept': 'application/json' } }, options || {});
      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      if (ctrl) opt.signal = ctrl.signal;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, cfg.timeout || 15000);
      return fetch(url, opt).then(function (r) {
        clearTimeout(timer);
        if (!r.ok) throw new Error('HTTP ' + r.status + ' · ' + url);
        return r.status === 204 ? null : r.json();
      }).catch(function (e) {
        clearTimeout(timer);
        NS.bus.emit('api:error', { path: path, error: e });
        throw e;
      });
    },

    _path: function (key, params) {
      var p = (this.config.endpoints || C.api.endpoints)[key];
      Object.keys(params || {}).forEach(function (k) { p = p.replace(':' + k, encodeURIComponent(params[k])); });
      return p;
    },

    _localList: function () {
      try { return JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch (e) { return []; }
    },
    _localSave: function (meta) {
      var list = this._localList().filter(function (x) { return x.id !== meta.id; });
      list.unshift(meta);
      list = list.slice(0, 30);
      try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (e) {}
      return meta;
    },

    /* ---------- 对外能力 ---------- */

    health: function () {
      if (!this.config.enabled) return Promise.resolve({ status: 'local', mode: 'browser-only', version: C.version });
      return this.request(this._path('health'));
    },

    /** 启动时拉取远端配置（失败静默降级为本地模式） */
    bootstrap: function () {
      var self = this;
      return this.request(this._path('config')).then(function (remote) {
        if (remote && remote.api) self.configure(remote.api);
        NS.bus.emit('api:ready', self.config);
        return self.config;
      }).catch(function () {
        NS.bus.emit('api:ready', self.config);
        return self.config;
      });
    },

    listDatasets: function () {
      if (!this.config.enabled) return Promise.resolve(this._localList());
      return this.request(this._path('datasets')).catch(function () { return API._localList(); });
    },

    saveDataset: function (dataset) {
      var meta = {
        id: dataset.id,
        name: dataset.name,
        sourceType: dataset.sourceType,
        rows: dataset.rows.length,
        columns: dataset.columns.length,
        createdAt: dataset.createdAt || Date.now()
      };
      if (!this.config.enabled) return Promise.resolve(this._localSave(meta));
      return this.request(this._path('datasets'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(meta)
      }).catch(function () { return API._localSave(meta); });
    },

    deleteDataset: function (id) {
      if (!this.config.enabled) {
        try { localStorage.setItem(STORE_KEY, JSON.stringify(this._localList().filter(function (x) { return x.id !== id; }))); } catch (e) {}
        return Promise.resolve(true);
      }
      return this.request(this._path('dataset', { id: id }), { method: 'DELETE' }).catch(function () { return true; });
    },

    /** 图表生成：本地 Analyzer / 远端算法服务 */
    generateCharts: function (dataset) {
      if (!this.config.enabled) return Promise.resolve(NS.Analyzer.buildViews(dataset));
      return this.request(this._path('charts', { id: dataset.id }), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ columns: dataset.columns, sample: dataset.rows.slice(0, 200) })
      }).catch(function () { return NS.Analyzer.buildViews(dataset); });
    },

    /** 文件上传：远端对象存储（当前仍由浏览器本地解析） */
    uploadFile: function (file) {
      if (!this.config.enabled) return NS.Parsers.parseFile(file);
      var fd = new FormData(); fd.append('file', file);
      return this.request(this._path('upload'), { method: 'POST', body: fd })
        .then(function (res) { return res && res.dataset ? res.dataset : NS.Parsers.parseFile(file); })
        .catch(function () { return NS.Parsers.parseFile(file); });
    },

    /** 导出：远端返回下载链接，本地返回 dataURL */
    exportChart: function (datasetId, faceIndex, canvas) {
      if (!this.config.enabled) return Promise.resolve(canvas ? canvas.toDataURL('image/png') : null);
      return this.request(this._path('export', { id: datasetId }) + '?face=' + faceIndex + '&format=png', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: canvas ? canvas.toDataURL('image/png') : null })
      }).catch(function () { return canvas ? canvas.toDataURL('image/png') : null; });
    }
  };

  NS.API = API;
})(window.DataCube);
