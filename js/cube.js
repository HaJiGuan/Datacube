/* Data Cube · 六面体渲染 + 四元数旋转
 * 惯性衰减思路参考 GitHub rawify/Trackball.js，拖拽改为屏幕固定轴增量：
 *   - 每步只用鼠标位移 dx/dy，不依赖绝对坐标：方向与鼠标严格一致，
 *     且可沿同一方向无限累加，真正 360°/720° 连续旋转，无球面饱和、无角度截断
 *   - 四元数累积姿态，无万向节锁；CSS 3D 坐标系为 x 右 / y 下 / z 朝观察者
 *   - 输入与渲染解耦：pointermove 只累积姿态，rAF 内一帧只写一次 transform
 *   - 基于 dt 的帧率无关运动 + 惯性与自动旋转融合，消除切换顿挫
 *   - 面切换的重型 UI 同步做节流，拖拽期间完全暂停
 *   - Shift+拖拽 / Q E 绕屏幕法线滚转，缩放锁定（无 wheel / pinch 缩放）
 */
(function (NS) {
  'use strict';
  var U = NS.Utils, C = NS.CONFIG;

  /* ---------- 四元数 ---------- */
  function qmul(a, b) {
    return [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
    ];
  }
  function qnorm(q) {
    var n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
  }
  function qAxis(axis, angle) {
    var n = Math.hypot(axis[0], axis[1], axis[2]) || 1;
    var s = Math.sin(angle / 2);
    return [axis[0] / n * s, axis[1] / n * s, axis[2] / n * s, Math.cos(angle / 2)];
  }
  function qConj(q) { return [-q[0], -q[1], -q[2], q[3]]; }
  function qslerp(a, b, t) {
    var d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (d < 0) { b = [-b[0], -b[1], -b[2], -b[3]]; d = -d; }
    if (d > 0.9995) return qnorm([U.lerp(a[0], b[0], t), U.lerp(a[1], b[1], t), U.lerp(a[2], b[2], t), U.lerp(a[3], b[3], t)]);
    var th = Math.acos(U.clamp(d, -1, 1)), s = Math.sin(th);
    var w1 = Math.sin((1 - t) * th) / s, w2 = Math.sin(t * th) / s;
    return [a[0] * w1 + b[0] * w2, a[1] * w1 + b[1] * w2, a[2] * w1 + b[2] * w2, a[3] * w1 + b[3] * w2];
  }
  function qRotate(q, v) {
    var x = q[0], y = q[1], z = q[2], w = q[3];
    var R = [
      [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
      [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]
    ];
    return [
      R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
      R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
      R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2]
    ];
  }
  function matrix3d(q) {
    var n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    var x = q[0] / n, y = q[1] / n, z = q[2] / n, w = q[3] / n, m = [
      1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
      2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
      2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
      0, 0, 0, 1
    ];
    return 'matrix3d(' + m.map(function (v) { return Math.abs(v) < 1e-8 ? 0 : +v.toFixed(6); }).join(',') + ')';
  }

  var S = Math.SQRT1_2;
  /* 六个面的本地姿态（与 CSS transform 一一对应） */
  var FACE_Q = [
    [0, 0, 0, 1],                       // front
    [0, S, 0, S],                       // right  : rotateY(90deg)
    [0, 1, 0, 0],                       // back   : rotateY(180deg)
    [0, -S, 0, S],                      // left   : rotateY(-90deg)
    [S, 0, 0, S],                       // top    : rotateX(90deg)
    [-S, 0, 0, S]                       // bottom : rotateX(-90deg)
  ];
  /* 面法向（本地坐标），用于 O(1) 判定当前正面，无需每帧 6 次矩阵乘法 */
  var FACE_N = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0], [0, -1, 0], [0, 1, 0]];
  var FACE_TRANSFORM = [
    'translateZ(var(--half))',
    'rotateY(90deg) translateZ(var(--half))',
    'rotateY(180deg) translateZ(var(--half))',
    'rotateY(-90deg) translateZ(var(--half))',
    'rotateX(90deg) translateZ(var(--half))',
    'rotateX(-90deg) translateZ(var(--half))'
  ];

  /* 从增量四元数取轴角，用于松手后的惯性（保证甩动方向与拖拽一致） */
  function axisAngle(q) {
    var s = Math.hypot(q[0], q[1], q[2]);
    if (s < 1e-9) return null;
    return { axis: [q[0] / s, q[1] / s, q[2] / s], angle: 2 * Math.atan2(s, q[3]) };
  }

  /* ---------- Cube ---------- */
  function Cube(scene, options) {
    this.scene = scene;
    this.opts = Object.assign({}, C.cube, options || {});
    this.q = qAxis([0, 1, 0], -0.50);
    this.q = qnorm(qmul(qAxis([1, 0, 0], -0.30), this.q));
    this.initialQ = this.q.slice();
    this.drag = null;
    this.vel = { axis: [0, 1, 0], angle: 0 };
    this.anim = null;
    this.auto = true;
    this.views = [];
    this.front = -1;
    this.dirty = false;
    this._lastNow = 0;
    this._focusEmitAt = 0;
    this._emittedFront = -1;
    this._raf = null;
    // 必须在 _build 之前绑定：_build 内的 resize() 会唤醒循环
    this._loop = this._loop.bind(this);
    this._build();
    this._emittedFront = this.front;   // 首屏由 app 主动同步，避免重复重绘
    this._bind();
    this._wake();
  }

  Cube.prototype._build = function () {
    var self = this;
    var cube = document.createElement('div');
    cube.className = 'dc-cube';
    cube.setAttribute('aria-label', '可全向拖拽旋转的数据魔方');

    // 内核：不透明实心体，紧贴玻璃面，保证半透明面不会透视到对面
    var core = document.createElement('div');
    core.className = 'dc-core';
    FACE_TRANSFORM.forEach(function (t) {
      var f = document.createElement('div');
      f.className = 'dc-core-face';
      f.style.transform = t.replace(/var\(--half\)/g, 'var(--core-half)');
      core.appendChild(f);
    });
    cube.appendChild(core);

    this.faces = C.faces.map(function (meta, i) {
      var el = document.createElement('div');
      el.className = 'dc-face';
      el.dataset.face = meta.id;
      el.dataset.index = i;
      el.style.transform = FACE_TRANSFORM[i];
      el.innerHTML =
        '<div class="dc-grid" aria-hidden="true"></div>' +
        '<div class="dc-face-inner">' +
          '<div class="dc-face-head">' +
            '<span class="dc-face-no">' + String(i + 1).padStart(2, '0') + '</span>' +
            '<div class="dc-face-heading"><div class="dc-face-title">' + U.esc(meta.label) + '</div>' +
            '<div class="dc-face-sub">' + U.esc(meta.tag) + '</div></div>' +
            '<span class="dc-face-badge">—</span>' +
          '</div>' +
          '<div class="dc-chart-wrap"><canvas class="dc-chart"></canvas></div>' +
          '<div class="dc-face-stats"></div>' +
        '</div>';
      cube.appendChild(el);
      return {
        el: el,
        canvas: el.querySelector('canvas'),
        titleEl: el.querySelector('.dc-face-title'),
        subEl: el.querySelector('.dc-face-sub'),
        badgeEl: el.querySelector('.dc-face-badge'),
        statsEl: el.querySelector('.dc-face-stats'),
        view: null
      };
    });

    this.el = cube;
    this.scene.appendChild(cube);
    this._applyTransform();
    this.resize();

    if (window.ResizeObserver) {
      this._ro = new ResizeObserver(U.debounce(function () { self.resize(); }, 80));
      this._ro.observe(this.scene);
    }
  };

  Cube.prototype.resize = function () {
    var r = this.scene.getBoundingClientRect();
    var size = Math.round(U.clamp(Math.min(r.width * 0.78, r.height * 0.82, this.opts.size), 250, 470));
    this.size = size;
    this.scene.style.setProperty('--dc-size', size + 'px');
    this.scene.style.setProperty('--half', (size / 2) + 'px');
    this.scene.style.setProperty('--core-half', (size / 2 - 3) + 'px');
    this.scene.style.setProperty('--perspective', (size * 2.7) + 'px');
    this.renderAll();
    this._wake();
  };

  /* 唤醒渲染循环（空闲时会休眠，不空转） */
  Cube.prototype._wake = function () {
    if (!this._raf) {
      this._lastNow = 0;
      this._raf = requestAnimationFrame(this._loop);
    }
  };

  /* 单步姿态累积：只算四元数，绝不碰 DOM。
     轴固定在屏幕坐标系（世界系）并左乘，因此无论魔方当前是什么姿态，
     向右拖永远是"表面跟着手向右走"，向下拖永远是"表面跟着手向下走"。
     只用相对位移 => 没有球面边界、没有单步角度上限，可以连续转任意圈数。 */
  Cube.prototype._step = function (e) {
    var d = this.drag;
    if (!d) return;
    var dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    d.moved += Math.abs(dx) + Math.abs(dy);
    d.x0 = e.clientX; d.y0 = e.clientY;
    if (!dx && !dy) return;

    var qd;
    if (e.shiftKey) {
      // 绕屏幕法线滚转：补齐第三轴自由度，同样可无限累加
      qd = qAxis([0, 0, 1], dx * this.opts.rollSpeed);
    } else {
      // CSS 3D：x 右、y 下、z 朝观察者（右手系）。
      // 绕 +Y 转正角 => 正面点向 +X（右）；绕 +X 转正角 => 正面点向 -Y（上）。
      // 故 dx 取正号、dy 取负号，才能与鼠标位移同向。
      var qy = qAxis([0, 1, 0], dx * d.k);
      var qx = qAxis([1, 0, 0], -dy * d.k);
      qd = qnorm(qmul(qy, qx));
    }
    this.q = qnorm(qmul(qd, this.q));

    var aa = axisAngle(qd);
    if (aa) {
      d.lastAxis = aa.axis;
      // 指数平滑角速度，松手后惯性更顺；这里只是甩动速度，不限制拖拽本身
      d.lastAngle = d.lastAngle * 0.4 + Math.min(aa.angle, 0.30) * 0.6;
    }
  };

  Cube.prototype._bind = function () {
    var self = this, sc = this.scene;

    sc.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      var r = sc.getBoundingClientRect();
      var radius = Math.max(80, Math.min(r.width, r.height) * 0.46);
      self.drag = {
        id: e.pointerId,
        // 每像素弧度：舞台越大越细腻，但完全不限制累计角度
        k: self.opts.dragSpeed * self.opts.dragGain / radius,
        lastAngle: 0, lastAxis: [0, 1, 0],
        moved: 0, startTime: performance.now(), x0: e.clientX, y0: e.clientY
      };
      self.anim = null;
      self.vel.angle = 0;
      self.el.classList.add('is-dragging');
      try { sc.setPointerCapture(e.pointerId); } catch (err) {}
      self._wake();
      e.preventDefault();
    });

    sc.addEventListener('pointermove', function (e) {
      if (!self.drag || e.pointerId !== self.drag.id) return;
      // 高刷鼠标一帧内可能产生多个事件：合并处理，姿态在 rAF 里统一提交
      var batch = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
      var list = batch && batch.length ? batch : [e];
      for (var i = 0; i < list.length; i++) self._step(list[i]);
      self.dirty = true;
      self._wake();
    });

    function endDrag(e) {
      if (!self.drag || (e.pointerId !== undefined && e.pointerId !== self.drag.id)) return;
      var d = self.drag;
      self.drag = null;
      self.el.classList.remove('is-dragging');
      var quick = performance.now() - d.startTime < 350 && d.moved < 7;
      if (quick) {
        var hit = document.elementFromPoint(e.clientX, e.clientY);
        var faceEl = hit && hit.closest ? hit.closest('.dc-face') : null;
        if (faceEl) self.focus(+faceEl.dataset.index);
      } else if (d.lastAngle > 0.002) {
        self.vel.axis = d.lastAxis;
        self.vel.angle = Math.min(d.lastAngle * 0.85, self.opts.maxInertia);
      }
      // 拖拽期间不同步右侧详情，松手后补一次
      self.dirty = true;
      self._flushFocus(performance.now(), true);
      self._wake();
      NS.bus.emit('cube:interaction', { type: quick ? 'face' : 'drag' });
    }
    sc.addEventListener('pointerup', endDrag);
    sc.addEventListener('pointercancel', endDrag);
    sc.addEventListener('lostpointercapture', endDrag);
    sc.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    // 缩放锁定：吃掉滚轮，提示用户仅支持旋转
    sc.addEventListener('wheel', function (e) {
      e.preventDefault();
      NS.bus.emit('cube:zoomblocked');
    }, { passive: false });

    window.addEventListener('keydown', function (e) {
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement && document.activeElement.tagName)) return;
      var step = 0.12;
      if (e.key >= '1' && e.key <= '6') { self.focus(+e.key - 1); return; }
      // 方向键 == 朝该方向拖拽一小步，符号与 _step 保持一致
      if (e.key === 'ArrowLeft') self.q = qnorm(qmul(qAxis([0, 1, 0], -step), self.q));
      else if (e.key === 'ArrowRight') self.q = qnorm(qmul(qAxis([0, 1, 0], step), self.q));
      else if (e.key === 'ArrowUp') self.q = qnorm(qmul(qAxis([1, 0, 0], step), self.q));
      else if (e.key === 'ArrowDown') self.q = qnorm(qmul(qAxis([1, 0, 0], -step), self.q));
      else if (e.key.toLowerCase() === 'q') self.q = qnorm(qmul(qAxis([0, 0, 1], -step), self.q));
      else if (e.key.toLowerCase() === 'e') self.q = qnorm(qmul(qAxis([0, 0, 1], step), self.q));
      else if (e.key.toLowerCase() === 'r') { self.reset(); return; }
      else if (e.key === ' ') { self.setAutoRotate(!self.auto); NS.bus.emit('cube:autorotate', self.auto); return; }
      else return;
      self.anim = null; self.vel.angle = 0;
      self.dirty = true;
      self._wake();
      e.preventDefault();
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) self._wake();
    });
  };

  Cube.prototype._applyTransform = function () {
    this.el.style.transform = matrix3d(this.q);
    this._updateFront();
  };

  /* 只需旋转矩阵第三行点乘六个面法向，省掉每帧 6 次 qRotate */
  Cube.prototype._updateFront = function () {
    var q = this.q, x = q[0], y = q[1], z = q[2], w = q[3];
    var r2 = [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
    var best = 0, bestZ = -Infinity;
    for (var i = 0; i < 6; i++) {
      var n = FACE_N[i];
      var vz = r2[0] * n[0] + r2[1] * n[1] + r2[2] * n[2];
      if (vz > bestZ) { bestZ = vz; best = i; }
    }
    if (best !== this.front) {
      this.front = best;
      for (var j = 0; j < 6; j++) this.faces[j].el.classList.toggle('is-front', j === best);
    }
  };

  /* 面变化事件节流：拖拽中完全不发，自动/惯性旋转最多每 170ms 一次，
     避免每跨一个面就重绘右侧详情大图（原来的主要卡顿源） */
  Cube.prototype._flushFocus = function (now, force) {
    if (this.front === this._emittedFront) return;
    if (!force && this.drag) return;
    if (!force && now - this._focusEmitAt < this.opts.focusEmitThrottle) return;
    this._emittedFront = this.front;
    this._focusEmitAt = now;
    NS.bus.emit('cube:focuschange', {
      index: this.front, face: C.faces[this.front], view: this.faces[this.front].view
    });
  };

  Cube.prototype._loop = function (now) {
    if (document.hidden) { this._raf = null; this._lastNow = 0; return; }
    var dt = this._lastNow ? U.clamp((now - this._lastNow) / 16.6667, 0.3, 3) : 1;
    this._lastNow = now;
    var o = this.opts, moved = false, finished = false;

    if (this.anim) {
      var t = U.clamp((now - this.anim.start) / this.anim.dur, 0, 1);
      var e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.q = qslerp(this.anim.from, this.anim.to, e);
      if (t >= 1) { this.anim = null; this.q = qnorm(this.q); finished = true; }
      moved = true;
    } else if (!this.drag) {
      // 惯性与自动旋转合成为一次增量，惯性衰减完不会突然"换轴顿一下"
      var qInc = null;
      if (this.vel.angle > o.minVelocity) {
        qInc = qAxis(this.vel.axis, this.vel.angle * dt);
        this.vel.angle *= Math.pow(o.damping, dt);
      } else {
        this.vel.angle = 0;
      }
      if (this.auto) {
        // 轴做低频进动：平时以竖直轴为主（易读），周期性倾斜到接近水平，
        // 这时绕轴巡游才会把顶面/底面翻到正面 —— 六个面都能自动看到。
        var ph = now * 0.00016;
        var wax = [
          0.30 + Math.sin(ph) * o.autoWobble,
          1,
          Math.sin(ph * 0.71 + 1.1) * o.autoWobble * 0.22
        ];
        var qa = qAxis(wax, o.autoRotateSpeed * dt);
        qInc = qInc ? qmul(qa, qInc) : qa;
      }
      if (qInc) { this.q = qnorm(qmul(qInc, this.q)); moved = true; }
    }

    if (this.dirty || moved) {
      this._applyTransform();
      this.dirty = false;
      if (moved) NS.bus.emit('cube:rotate', { front: this.front, dragging: !!this.drag });
    }
    this._flushFocus(now, finished);

    // 空闲时休眠，不再空转占 GPU
    if (!this.anim && !this.drag && !this.auto && !this.dirty && this.vel.angle === 0) {
      this._raf = null; this._lastNow = 0; return;
    }
    this._raf = requestAnimationFrame(this._loop);
  };

  /* ---------- 公开 API ---------- */
  Cube.prototype.focus = function (index) {
    index = U.clamp(index | 0, 0, 5);
    this.vel.angle = 0;
    var tilt = qmul(qAxis([1, 0, 0], this.opts.focusTiltX), qAxis([0, 1, 0], this.opts.focusTiltY));
    this.anim = {
      from: this.q.slice(),
      to: qnorm(qmul(tilt, qConj(FACE_Q[index]))),
      start: performance.now(),
      dur: this.opts.focusDuration
    };
    this._wake();
    NS.bus.emit('cube:focusstart', { index: index });
  };

  Cube.prototype.reset = function () {
    this.vel.angle = 0;
    this.anim = { from: this.q.slice(), to: this.initialQ.slice(), start: performance.now(), dur: 620 };
    this._wake();
    NS.bus.emit('cube:reset');
  };

  Cube.prototype.setAutoRotate = function (on) {
    this.auto = !!on;
    this._wake();
    NS.bus.emit('cube:autorotate', this.auto);
  };

  Cube.prototype.setViews = function (views) {
    this.views = views || [];
    for (var i = 0; i < 6; i++) this.setFaceView(i, this.views[i] || null);
    this._emittedFront = -1;   // 视图换了，强制同步一次详情
    this._flushFocus(performance.now(), true);
  };

  Cube.prototype.setFaceView = function (i, view) {
    var f = this.faces[i];
    if (!f) return;
    f.view = view;
    var meta = C.faces[i];
    if (!view) {
      f.titleEl.textContent = meta.label;
      f.subEl.textContent = '等待导入数据';
      f.badgeEl.textContent = '—';
      f.statsEl.innerHTML = '<span class="dc-stat">暂无数据</span>';
      var c = f.canvas.getContext('2d');
      c.clearRect(0, 0, f.canvas.width, f.canvas.height);
      return;
    }
    f.titleEl.textContent = view.title || meta.label;
    f.subEl.textContent = (view.subtitle || meta.tag) + ' · ' + (view.rowCount || 0) + ' 行';
    f.badgeEl.textContent = (view.type || '').toUpperCase();
    f.statsEl.innerHTML = (view.stats || []).slice(0, 3).map(function (s) {
      return '<span class="dc-stat"><b>' + U.esc(s.value) + '</b><i>' + U.esc(s.label) + '</i></span>';
    }).join('');
    NS.Charts.render(f.canvas, view, { alpha: this.opts.chartAlpha });
  };

  Cube.prototype.renderAll = function () {
    for (var i = 0; i < 6; i++) if (this.faces[i] && this.faces[i].view) {
      NS.Charts.render(this.faces[i].canvas, this.faces[i].view, { alpha: this.opts.chartAlpha });
    }
  };

  Cube.prototype.setGlassAlpha = function (a) {
    this.opts.glassAlpha = U.clamp(a, 0.2, 0.95);
    this.el.style.setProperty('--glass-alpha', this.opts.glassAlpha);
  };
  Cube.prototype.setChartAlpha = function (a) {
    this.opts.chartAlpha = U.clamp(a, 0.3, 1);
    this.renderAll();
  };
  Cube.prototype.frontIndex = function () { return this.front; };
  Cube.prototype.destroy = function () {
    if (this._raf) cancelAnimationFrame(this._raf);
    if (this._ro) this._ro.disconnect();
  };

  NS.Cube = Cube;
  NS.CubeMath = { qmul: qmul, qAxis: qAxis, qslerp: qslerp, qRotate: qRotate, matrix3d: matrix3d, FACE_Q: FACE_Q };
})(window.DataCube);
