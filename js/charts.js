/* Data Cube · 高清 Canvas 图表引擎（零依赖）
 * 所有填充色带 alpha（默认低于魔方本体的透明度），描边为实色，保证 3D 旋转下依然清晰。
 */
(function (NS) {
  'use strict';
  var U = NS.Utils, C = NS.CONFIG;
  var CH = {};

  var FONT = '"Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
  function f(size, weight) { return (weight || 400) + ' ' + size + 'px ' + FONT; }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function label(ctx, s, x, y, opt) {
    opt = opt || {};
    ctx.save();
    ctx.font = f(opt.size || 10, opt.weight);
    ctx.fillStyle = opt.color || C.ink.muted;
    ctx.textAlign = opt.align || 'left';
    ctx.textBaseline = opt.baseline || 'alphabetic';
    if (opt.rotate) { ctx.translate(x, y); ctx.rotate(opt.rotate); ctx.fillText(s, 0, 0); }
    else ctx.fillText(s, x, y);
    ctx.restore();
  }

  function gridY(ctx, box, max, lines, base) {
    var n = lines || 4, off = base || 0;
    ctx.save();
    ctx.strokeStyle = C.ink.grid; ctx.lineWidth = 1;
    for (var i = 0; i <= n; i++) {
      var y = box.y + box.h - box.h * i / n;
      ctx.beginPath(); ctx.moveTo(box.x, y + 0.5); ctx.lineTo(box.x + box.w, y + 0.5); ctx.stroke();
      label(ctx, U.fmtNumber(off + max * i / n, 1), box.x - 6, y + 3, { align: 'right', size: 9 });
    }
    ctx.restore();
  }

  function legend(ctx, series, x, y, maxW) {
    ctx.save();
    var cx = x, cy = y;
    series.slice(0, 4).forEach(function (s) {
      var name = U.truncate(s.name || '', 10);
      var w = 12 + 6 + name.length * 7 + 14;
      if (cx + w > x + maxW) { cx = x; cy += 14; }
      ctx.fillStyle = s.color || C.palette[0];
      roundRect(ctx, cx, cy - 7, 9, 9, 2); ctx.fill();
      label(ctx, name, cx + 13, cy + 1, { size: 9.5, color: C.ink.text });
      cx += w;
    });
    ctx.restore();
  }

  function seriesColor(s, i, alpha) {
    var hex = (s.colors && s.colors[i]) || s.color || U.colorAt(i);
    return U.alpha(hex, alpha);
  }

  /* ---------------- 各类图表 ---------------- */

  function bar(ctx, box, view, a) {
    var vals = view.series[0] ? view.series[0].values : [];
    var n = vals.length; if (!n) return;
    var max = U.niceMax(Math.max.apply(null, vals) || 1);
    gridY(ctx, box, max, 4);
    var slot = box.w / n, bw = Math.min(slot * 0.62, 46), inner = box.h - 14;
    var rot = n <= 10 && U.mean(view.labels.map(function (l) { return String(l).length; })) > 4;
    for (var i = 0; i < n; i++) {
      var h = Math.max(2, (vals[i] / max) * inner);
      var x = box.x + slot * i + (slot - bw) / 2, y = box.y + box.h - h;
      ctx.fillStyle = seriesColor(view.series[0], i, a);
      roundRect(ctx, x, y, bw, h, Math.min(4, bw / 4)); ctx.fill();
      ctx.strokeStyle = U.alpha((view.series[0].colors && view.series[0].colors[i]) || U.colorAt(i), 0.95);
      ctx.lineWidth = 1.2; ctx.stroke();
      if (n <= 12) label(ctx, U.fmtNumber(vals[i], 1), x + bw / 2, y - 5, { align: 'center', size: 9, color: C.ink.text });
      var lx = box.x + slot * i + slot / 2;
      if (rot) label(ctx, U.truncate(view.labels[i], 8), lx, box.y + box.h + 12, { align: 'right', size: 9, rotate: -Math.PI / 5 });
      else label(ctx, U.truncate(view.labels[i], 6), lx, box.y + box.h + 13, { align: 'center', size: 9 });
    }
  }

  function hbar(ctx, box, view, a) {
    var vals = view.series[0] ? view.series[0].values : [];
    var n = vals.length; if (!n) return;
    var max = U.niceMax(Math.max.apply(null, vals) || 1);
    var labW = Math.min(74, box.w * 0.3), plotX = box.x + labW, plotW = box.w - labW - 30;
    ctx.save(); ctx.strokeStyle = C.ink.grid;
    for (var g = 0; g <= 4; g++) {
      var gx = plotX + plotW * g / 4;
      ctx.beginPath(); ctx.moveTo(gx + 0.5, box.y); ctx.lineTo(gx + 0.5, box.y + box.h - 12); ctx.stroke();
    }
    ctx.restore();
    var slot = (box.h - 12) / n, bh = Math.min(slot * 0.62, 26);
    for (var i = 0; i < n; i++) {
      var w = Math.max(2, vals[i] / max * plotW), y = box.y + slot * i + (slot - bh) / 2;
      ctx.fillStyle = seriesColor(view.series[0], i, a);
      roundRect(ctx, plotX, y, w, bh, Math.min(4, bh / 2)); ctx.fill();
      ctx.strokeStyle = U.alpha((view.series[0].colors && view.series[0].colors[i]) || U.colorAt(i), 0.95);
      ctx.lineWidth = 1.1; ctx.stroke();
      label(ctx, U.truncate(view.labels[i], 9), plotX - 6, y + bh / 2 + 3, { align: 'right', size: 9.5, color: C.ink.text });
      label(ctx, U.fmtNumber(vals[i], 1), plotX + w + 5, y + bh / 2 + 3, { size: 9, color: C.ink.text });
    }
  }

  function lineChart(ctx, box, view, a, isArea) {
    var series = view.series || [], n = view.labels.length;
    if (!series.length || !n) return;
    var all = series.reduce(function (acc, s) { return acc.concat(s.values); }, []);
    var min = Math.min(0, Math.min.apply(null, all));
    var max = U.niceMax(Math.max.apply(null, all) * 1.08 || 1);
    var top = box.y + (series.length > 1 ? 16 : 4), h = box.y + box.h - 24 - top;
    if (series.length > 1) legend(ctx, series, box.x, box.y + 8, box.w);
    gridY(ctx, { x: box.x, y: top, w: box.w, h: h }, max - min, 4, min);
    // gridY 从 0 起，需要平移到 min
    var X = function (i) { return box.x + (n === 1 ? box.w / 2 : box.w * i / (n - 1)); };
    var Y = function (v) { return top + h - (v - min) / (max - min) * h; };
    series.forEach(function (s, k) {
      var hex = s.color || U.colorAt(k + 3);
      var pts = s.values.map(function (v, i) { return [X(i), Y(v || 0)]; });
      if (isArea && k === 0) {
        var grad = ctx.createLinearGradient(0, top, 0, top + h);
        grad.addColorStop(0, U.alpha(hex, Math.min(0.95, a)));
        grad.addColorStop(1, U.alpha(hex, 0.04));
        ctx.beginPath(); ctx.moveTo(pts[0][0], top + h);
        pts.forEach(function (p) { ctx.lineTo(p[0], p[1]); });
        ctx.lineTo(pts[pts.length - 1][0], top + h); ctx.closePath();
        ctx.fillStyle = grad; ctx.fill();
      }
      ctx.beginPath();
      pts.forEach(function (p, i) { i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
      ctx.strokeStyle = hex; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
      var step = Math.max(1, Math.ceil(n / 14));
      pts.forEach(function (p, i) {
        if (i % step === 0 || i === n - 1) {
          ctx.beginPath(); ctx.arc(p[0], p[1], 2.2, 0, Math.PI * 2);
          ctx.fillStyle = hex; ctx.fill();
        }
      });
    });
    var stepLabel = Math.max(1, Math.ceil(n / 6));
    for (var i = 0; i < n; i += stepLabel) {
      label(ctx, U.truncate(view.labels[i], 6), X(i), box.y + box.h - 6, { align: 'center', size: 9 });
    }
  }

  function donut(ctx, box, view, a) {
    var vals = view.series[0] ? view.series[0].values : [];
    var total = U.sum(vals); if (!total) return;
    var legendW = U.clamp(box.w * 0.4, 76, 138);
    var cx = box.x + (box.w - legendW) / 2, cy = box.y + box.h / 2 - 4;
    var R = Math.min(box.w - legendW, box.h) * 0.36;
    var thick = R * 0.46;
    var ang = -Math.PI / 2;
    vals.forEach(function (v, i) {
      var sweep = v / total * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, R, ang, ang + sweep);
      ctx.arc(cx, cy, R - thick, ang + sweep, ang, true);
      ctx.closePath();
      ctx.fillStyle = seriesColor(view.series[0], i, a); ctx.fill();
      ctx.strokeStyle = 'rgba(4, 28, 36, 0.85)'; ctx.lineWidth = 1.5; ctx.stroke();
      ang += sweep;
    });
    label(ctx, U.fmtNumber(total, 0), cx, cy + 2, { align: 'center', size: Math.max(13, R * 0.28), weight: 600, color: C.ink.text });
    label(ctx, '总计', cx, cy + 16, { align: 'center', size: 9 });
    var lx = box.x + box.w - legendW + 4, ly = box.y + 12;
    var rowH = Math.min(20, (box.h - 16) / Math.max(1, vals.length));
    vals.forEach(function (v, i) {
      ctx.fillStyle = seriesColor(view.series[0], i, Math.min(0.98, a + 0.1));
      roundRect(ctx, lx, ly + i * rowH - 7, 8, 8, 2); ctx.fill();
      label(ctx, U.truncate(view.labels[i], 9), lx + 12, ly + i * rowH, { size: 9.5, color: C.ink.text });
      label(ctx, Math.round(v / total * 100) + '%', lx + legendW - 6, ly + i * rowH, { align: 'right', size: 9, color: C.ink.text });
    });
  }

  function scatter(ctx, box, view, a) {
    var pts = view.points || []; if (!pts.length) return;
    var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
    var xmin = Math.min.apply(null, xs), xmax = Math.max.apply(null, xs);
    var ymin = Math.min.apply(null, ys), ymax = Math.max.apply(null, ys);
    if (xmax === xmin) xmax = xmin + 1; if (ymax === ymin) ymax = ymin + 1;
    var pad = { l: 40, r: 10, t: 10, b: 30 };
    var px = box.x + pad.l, py = box.y + pad.t, pw = box.w - pad.l - pad.r, ph = box.h - pad.t - pad.b;
    ctx.save(); ctx.strokeStyle = C.ink.grid;
    for (var g = 0; g <= 4; g++) {
      var gy = py + ph * g / 4, gx = px + pw * g / 4;
      ctx.beginPath(); ctx.moveTo(px, gy + 0.5); ctx.lineTo(px + pw, gy + 0.5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(gx + 0.5, py); ctx.lineTo(gx + 0.5, py + ph); ctx.stroke();
      label(ctx, U.fmtNumber(ymax - (ymax - ymin) * g / 4, 1), px - 6, gy + 3, { align: 'right', size: 8.5 });
      label(ctx, U.fmtNumber(xmin + (xmax - xmin) * g / 4, 1), gx, py + ph + 13, { align: 'center', size: 8.5 });
    }
    ctx.restore();
    var X = function (v) { return px + (v - xmin) / (xmax - xmin) * pw; };
    var Y = function (v) { return py + ph - (v - ymin) / (ymax - ymin) * ph; };
    pts.forEach(function (p) {
      ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 3.4, 0, Math.PI * 2);
      ctx.fillStyle = U.alpha(U.colorAt(p.ci), a); ctx.fill();
      ctx.strokeStyle = U.alpha(U.colorAt(p.ci), 1); ctx.lineWidth = 1; ctx.stroke();
    });
    // 回归趋势线
    var mx = U.mean(xs), my = U.mean(ys), num = 0, den = 0;
    pts.forEach(function (p) { num += (p.x - mx) * (p.y - my); den += Math.pow(p.x - mx, 2); });
    if (den) {
      var k = num / den, b = my - k * mx;
      ctx.beginPath();
      ctx.moveTo(X(xmin), Y(k * xmin + b)); ctx.lineTo(X(xmax), Y(k * xmax + b));
      ctx.strokeStyle = U.alpha('#ffffff', 0.6); ctx.setLineDash([5, 4]); ctx.lineWidth = 1.4; ctx.stroke(); ctx.setLineDash([]);
    }
    label(ctx, U.truncate(view.xLabel || '', 14), px + pw, py + ph + 25, { align: 'right', size: 9, color: C.ink.text });
    label(ctx, U.truncate(view.yLabel || '', 14), px, py - 2, { size: 9, color: C.ink.text });
  }

  function groupbar(ctx, box, view, a) {
    var series = view.series || [], g = view.labels.length;
    if (!series.length || !g) return;
    var top = box.y + 16, h = box.y + box.h - 24 - top;
    var max = U.niceMax(Math.max.apply(null, series.reduce(function (acc, s) { return acc.concat(s.values); }, [])) * 1.05 || 1);
    legend(ctx, series, box.x, box.y + 8, box.w);
    gridY(ctx, { x: box.x, y: top, w: box.w, h: h }, max, 4);
    var slot = box.w / g, bw = Math.min(slot * 0.72 / series.length, 22);
    for (var i = 0; i < g; i++) {
      series.forEach(function (s, k) {
        var v = s.values[i] || 0, bh = Math.max(1, v / max * h);
        var x = box.x + slot * i + slot / 2 - (bw * series.length) / 2 + k * bw;
        var y = top + h - bh;
        ctx.fillStyle = U.alpha(s.color || U.colorAt(k), a);
        roundRect(ctx, x + 1, y, bw - 2, bh, 2); ctx.fill();
        ctx.strokeStyle = U.alpha(s.color || U.colorAt(k), 0.95); ctx.lineWidth = 1; ctx.stroke();
      });
      label(ctx, U.truncate(view.labels[i], 7), box.x + slot * i + slot / 2, box.y + box.h - 6, { align: 'center', size: 9 });
    }
  }

  function radar(ctx, box, view, a) {
    var vals = view.series[0] ? view.series[0].values : [];
    var n = vals.length; if (n < 3) { hbar(ctx, box, view, a); return; }
    var cx = box.x + box.w / 2, cy = box.y + box.h / 2 + 2;
    var R = Math.min(box.w, box.h) * 0.34;
    var ang = function (i) { return -Math.PI / 2 + i * 2 * Math.PI / n; };
    ctx.save();
    for (var ring = 1; ring <= 4; ring++) {
      ctx.beginPath();
      for (var i = 0; i < n; i++) {
        var r = R * ring / 4, x = cx + Math.cos(ang(i)) * r, y = cy + Math.sin(ang(i)) * r;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath(); ctx.strokeStyle = C.ink.grid; ctx.lineWidth = 1; ctx.stroke();
    }
    for (var j = 0; j < n; j++) {
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang(j)) * R, cy + Math.sin(ang(j)) * R);
      ctx.strokeStyle = C.ink.grid; ctx.stroke();
    }
    ctx.beginPath();
    vals.forEach(function (v, i) {
      var r = R * U.clamp(v, 0, 100) / 100;
      var x = cx + Math.cos(ang(i)) * r, y = cy + Math.sin(ang(i)) * r;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = U.alpha('#38bdf8', Math.min(0.55, a * 0.6)); ctx.fill();
    ctx.strokeStyle = '#67e8f9'; ctx.lineWidth = 2; ctx.stroke();
    vals.forEach(function (v, i) {
      var r = R * U.clamp(v, 0, 100) / 100;
      ctx.beginPath(); ctx.arc(cx + Math.cos(ang(i)) * r, cy + Math.sin(ang(i)) * r, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = U.colorAt(i); ctx.fill();
      var lx = cx + Math.cos(ang(i)) * (R + 15), ly = cy + Math.sin(ang(i)) * (R + 15);
      label(ctx, U.truncate(view.labels[i], 7), lx, ly + 3, {
        align: Math.cos(ang(i)) > 0.3 ? 'left' : Math.cos(ang(i)) < -0.3 ? 'right' : 'center', size: 9, color: C.ink.text
      });
    });
    ctx.restore();
  }

  function heatmap(ctx, box, view, a) {
    var m = view.matrix || [], n = m.length; if (!n) return;
    var labW = Math.min(64, box.w * 0.26), padTop = 20;
    var cw = (box.w - labW - 6) / n, chh = (box.h - padTop - 8) / n;
    for (var i = 0; i < n; i++) {
      label(ctx, view.labels[i], box.x + labW - 4, box.y + padTop + chh * i + chh / 2 + 3, { align: 'right', size: 8.5, color: C.ink.text });
      label(ctx, view.labels[i], box.x + labW + cw * i + cw / 2, box.y + padTop - 6, { align: 'center', size: 8.5, rotate: -Math.PI / 6 });
      for (var j = 0; j < n; j++) {
        var v = U.clamp(m[i][j], -1, 1);
        var hex = v >= 0 ? U.colorAt(0) : U.colorAt(4);
        var alpha = U.clamp(Math.abs(v) * a + 0.10, 0.10, a);
        ctx.fillStyle = U.alpha(hex, alpha);
        roundRect(ctx, box.x + labW + cw * j + 1, box.y + padTop + chh * i + 1, cw - 2, chh - 2, 3); ctx.fill();
        ctx.strokeStyle = 'rgba(180,245,255,0.12)'; ctx.lineWidth = 1; ctx.stroke();
        if (cw > 38 && chh > 24) label(ctx, v.toFixed(2), box.x + labW + cw * j + cw / 2, box.y + padTop + chh * i + chh / 2 + 3, { align: 'center', size: 8.5, color: '#ffffff' });
      }
    }
  }

  var RENDERERS = {
    bar: bar, hbar: hbar, line: function (c, b, v, a) { lineChart(c, b, v, a, false); },
    area: function (c, b, v, a) { lineChart(c, b, v, a, true); },
    donut: donut, scatter: scatter, groupbar: groupbar, radar: radar, heatmap: heatmap
  };

  /**
   * 渲染到 canvas。尺寸取元素实际 CSS 尺寸，backing store 按 DPR×1.5 放大，
   * 这样在 CSS 3D 透视/旋转下文字与线条仍然锐利。
   */
  CH.render = function (canvas, view, opts) {
    if (!canvas || !view) return;
    opts = opts || {};
    // 注意：3D 变换下 getBoundingClientRect() 返回投影外接框，必须用 clientWidth/Height 取布局尺寸
    var w = Math.round(opts.width || canvas.clientWidth || 300);
    var h = Math.round(opts.height || canvas.clientHeight || 220);
    if (w < 40 || h < 40) return;
    var dpr = U.clamp((window.devicePixelRatio || 1) * 1.6, 1.5, 3);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.textBaseline = 'alphabetic';

    var alpha = opts.alpha != null ? opts.alpha : C.cube.chartAlpha;
    var box = { x: 40, y: 8, w: w - 52, h: h - 28 };
    if (view.type === 'hbar' || view.type === 'donut' || view.type === 'radar' || view.type === 'heatmap') {
      box = { x: 8, y: 8, w: w - 18, h: h - 18 };
    }
    if (view.type === 'scatter') box = { x: 6, y: 8, w: w - 14, h: h - 18 };

    var fn = RENDERERS[view.type] || hbar;
    try { fn(ctx, box, view, alpha); }
    catch (e) { console.warn('[DataCube] chart render failed', view.type, e); }
  };

  CH.renderers = Object.keys(RENDERERS);
  NS.Charts = CH;
})(window.DataCube);
