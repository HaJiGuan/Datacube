/* Data Cube · 通用工具 */
(function (NS) {
  'use strict';

  var U = {};

  U.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.uid = function (p) { return (p || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7); };
  U.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  U.truncate = function (s, n) {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  };

  U.isFiniteNumber = function (v) { return typeof v === 'number' && isFinite(v); };

  /** 解析数字：兼容千分位、货币符号、百分号、全角字符、科学计数法 */
  U.parseNumber = function (v) {
    if (U.isFiniteNumber(v)) return v;
    if (v == null || typeof v === 'boolean') return null;
    var s = String(v).trim();
    if (!s || s === '-' || s === '—' || /^(n\/a|na|null|nan|none|无|空)$/i.test(s)) return null;
    s = s.replace(/[\uFF0C\uFFE5\u00A0\s]/g, '')
         .replace(/[¥￥$€£元]/g, '')
         .replace(/,/g, '');
    var pct = /%$/.test(s);
    if (pct) s = s.replace(/%$/, '');
    if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return null;
    var n = Number(s);
    return isFinite(n) ? (pct ? n / 100 : n) : null;
  };

  /** 日期识别：ISO / 中文 / 斜杠 / 年月 / Excel 序列号 */
  U.parseDate = function (v) {
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
    if (U.isFiniteNumber(v)) {
      if (v > 20000 && v < 60000) return new Date(Date.UTC(1899, 11, 30) + v * 86400000);
      return null;
    }
    if (v == null) return null;
    var s = String(v).trim();
    if (!s || s.length > 32) return null;
    if (/^\d{4}[-/年]\d{1,2}([-/月]\d{1,2}日?)?([ T]\d{1,2}:\d{2}(:\d{2})?)?$/.test(s)) {
      var t = s.replace(/[年月]/g, '-').replace(/日/g, '').replace(/\//g, '-');
      var d = new Date(t.replace(' ', 'T'));
      if (!isNaN(d.getTime())) return d;
    }
    if (/^\d{4}[-/]\d{1,2}$/.test(s)) {
      var d2 = new Date(s.replace('/', '-') + '-01');
      if (!isNaN(d2.getTime())) return d2;
    }
    // 只接受明确的日期格式，避免把 "2024" 之类的纯数字误判为时间
    return null;
  };

  U.fmtNumber = function (n, digits) {
    if (n == null || !isFinite(n)) return '—';
    var d = digits == null ? 2 : digits;
    var abs = Math.abs(n);
    if (abs >= 1e9) return (n / 1e9).toFixed(d) + 'B';
    if (abs >= 1e6) return (n / 1e6).toFixed(d) + 'M';
    if (abs >= 1e4) return (n / 1e3).toFixed(1) + 'k';
    if (Number.isInteger(n)) return String(n);
    return n.toFixed(d).replace(/\.?0+$/, '');
  };

  U.fmtValue = function (v) {
    if (v == null) return '—';
    if (U.isFiniteNumber(v)) return U.fmtNumber(v);
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (typeof v === 'object') return U.truncate(JSON.stringify(v), 40);
    return U.truncate(v, 40);
  };

  /** #RRGGBB + alpha -> rgba() */
  U.alpha = function (hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + U.clamp(a, 0, 1) + ')';
  };

  U.colorAt = function (i) { return NS.CONFIG.palette[i % NS.CONFIG.palette.length]; };

  U.niceMax = function (v) {
    if (!(v > 0)) return 1;
    var exp = Math.floor(Math.log10(v));
    var f = v / Math.pow(10, exp);
    var nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return nf * Math.pow(10, exp);
  };

  U.sum = function (arr) { return arr.reduce(function (a, b) { return a + (Number(b) || 0); }, 0); };
  U.mean = function (arr) { return arr.length ? U.sum(arr) / arr.length : 0; };

  /** 极简事件总线：外部系统可 on('*') 订阅，作为预留集成端口 */
  U.Emitter = function () { this._h = {}; };
  U.Emitter.prototype.on = function (evt, fn) {
    (this._h[evt] = this._h[evt] || []).push(fn);
    return this;
  };
  U.Emitter.prototype.off = function (evt, fn) {
    if (!this._h[evt]) return this;
    this._h[evt] = this._h[evt].filter(function (f) { return f !== fn; });
    return this;
  };
  U.Emitter.prototype.emit = function (evt, payload) {
    var all = (this._h[evt] || []).concat(this._h['*'] || []);
    for (var i = 0; i < all.length; i++) {
      try { all[i](payload, evt); } catch (e) { console.warn('[DataCube] listener error', evt, e); }
    }
    return this;
  };

  U.debounce = function (fn, ms) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  };

  U.readFile = function (file, as) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(new Error('文件读取失败：' + file.name)); };
      if (as === 'buffer') r.readAsArrayBuffer(file);
      else r.readAsText(file, 'UTF-8');
    });
  };

  U.download = function (filename, blobOrUrl) {
    var a = document.createElement('a');
    a.href = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };

  NS.Utils = U;
  NS.bus = new U.Emitter();
})(window.DataCube);
