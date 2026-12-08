/* Data Cube · 全局配置
 * 所有可调参数集中在此，方便后续上线时由 /api/config 覆盖。
 */
window.DataCube = window.DataCube || {};
(function (NS) {
  'use strict';

  NS.CONFIG = {
    version: '1.0.0',

    /* 魔方本体：青色玻璃、较通透；图表填充更实一些，保证数据读得清 */
    cube: {
      size: 470,                 // 逻辑基准尺寸，实际由 CSS clamp 自适应
      perspective: 1600,
      glassAlpha: 0.52,          // 本体不透明度（透明度 ≈ 48%）
      chartAlpha: 0.86,          // 图表不透明度（透明度 ≈ 14%，低于本体）
      coreAlpha: 0.94,           // 内核不透明度：保证不透视到其他面
      dragSpeed: 1.0,            // 拖拽灵敏度（屏幕轴增量，无角度上限）
      dragGain: 1.55,            // 每像素弧度系数 = dragSpeed * dragGain / 轨迹半径
      rollSpeed: 0.0065,         // Shift+拖拽 / Q E 绕屏幕法线滚转灵敏度
      damping: 0.94,             // 惯性衰减（参考 rawify/Trackball.js），按帧时间归一
      minVelocity: 0.00012,
      maxInertia: 0.16,          // 松手后单帧最大惯性角速度（仅影响甩动，不限制拖拽）
      autoRotateSpeed: 0.0018,
      autoWobble: 1.15,          // 自动旋转轴的低频进动幅度（周期性接近水平，顶/底面也会露出）
      focusDuration: 640,        // 面聚焦插值时长 ms
      focusEmitThrottle: 170,    // 面变化事件节流，避免旋转中反复重绘详情
      focusTiltY: -0.20,         // 聚焦后保留一点倾角，仍是立方体而不是平板
      focusTiltX: -0.13,
      zoomLocked: true           // 缩放锁定，只允许旋转
    },

    /* 图表多色系：暖冷交错，单色也能看出层次 */
    palette: [
      '#ff6b6b', '#ffd166', '#8b5cf6', '#4ade80', '#38bdf8',
      '#f472b6', '#fb923c', '#2dd4bf', '#a3e635', '#60a5fa',
      '#e879f9', '#facc15'
    ],

    ink: {
      text: '#e8fbff',
      muted: '#8fc4cf',
      grid: 'rgba(126, 224, 235, 0.16)',
      axis: 'rgba(126, 224, 235, 0.42)'
    },

    faces: [
      { id: 'front',  label: '数据分布', tag: 'DISTRIBUTION' },
      { id: 'right',  label: '趋势变化', tag: 'TREND' },
      { id: 'back',   label: '构成占比', tag: 'COMPOSITION' },
      { id: 'left',   label: '相关关系', tag: 'CORRELATION' },
      { id: 'top',    label: '分组对比', tag: 'COMPARISON' },
      { id: 'bottom', label: '数据画像', tag: 'PROFILE' }
    ],

    maxRows: 30000,
    previewRows: 8,

    /* ---------- 上线预留端口 ---------- */
    api: {
      enabled: false,            // 后端就绪后改为 true（或由 /api/config 下发）
      baseURL: '',               // 例如 https://api.example.com
      timeout: 15000,
      localPort: 8787,           // server.js 默认监听端口
      endpoints: {
        health:    '/api/health',
        config:    '/api/config',
        datasets:  '/api/datasets',
        dataset:   '/api/datasets/:id',
        upload:    '/api/datasets/upload',
        charts:    '/api/datasets/:id/charts',
        export:    '/api/datasets/:id/export'
      }
    },

    supported: [
      '.csv', '.tsv', '.txt', '.log',
      '.xlsx', '.xlsm', '.xls', '.xlsb', '.ods',
      '.json', '.geojson', '.xml', '.yaml', '.yml',
      '.md', '.markdown'
    ]
  };
})(window.DataCube);
