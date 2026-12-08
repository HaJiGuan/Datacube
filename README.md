[README-for-ai-repo.md](https://github.com/user-attachments/files/36022301/README-for-ai-repo.md)
# 数据魔方 · Data Cube

> A six-sided, cyan-glass 3D cube that turns your files into statistical charts.
> 一个把文件变成统计图表的青色玻璃六面体数据魔方。

[English](#english) · [中文](#中文)

---

<a id="english"></a>
## English

### Overview

**Data Cube** is a browser-based, dependency-free data visualisation project. A draggable 3D cube built with CSS 3D transforms and quaternion rotation carries six live charts — one per face. Import a file (or paste text), and the app infers column types and automatically generates six complementary views of the same dataset.

All parsing happens **inside the browser**. There is no backend, no database, no build step, and no account required. A tiny Node static server is included for local development and for the reserved REST endpoints; it is optional.

### Features

- **True 360° rotation** — screen-axis incremental rotation follows the cursor exactly, with no angular limit, no gimbal lock, and no saturation at the cube edges. `Shift + drag` or `Q` / `E` rolls around the screen normal. Inertial damping is adapted from `rawify/Trackball.js`.
- **Six glass faces, no see-through** — cyan translucent panels (52% opacity) over an opaque inner core, so you never see the opposite face. Chart fills are more solid (86%) and use a 12-colour palette for legibility. Both values are adjustable with sliders.
- **Nine chart types** — bar, horizontal bar, line/area, donut, scatter, grouped bar, radar, correlation heatmap, and summary cards, rendered by a self-contained high-DPI Canvas 2D engine.
- **Wide format support** — `.csv` `.tsv` `.txt` `.log` `.xlsx` `.xlsm` `.xls` `.xlsb` `.ods` `.json` `.geojson` `.xml` `.yaml` `.yml` `.md` `.markdown`. Multi-select, whole-page drag & drop, paste-from-clipboard, and Excel worksheet switching. SheetJS is bundled locally in `vendor/`, so Excel works offline.
- **Two display modes** — *Single dataset* (six views of one file) or *Multi-file* (one file per face). The front face has an enlarged detail view, statistics, a raw-data preview, and PNG export.
- **Zoom locked** — size adapts to the viewport; scrolling does not zoom. Idle and background tabs put the render loop to sleep.

### Quick Start

Requires Node.js >= 18 (only for the local static server).

```bash
cd data-cube
npm run dev        # equivalent to `npm start` / `node server.js`
```

Open <http://localhost:8787/>. The app ships with a 96-row sample sales dataset, so the cube is populated immediately.

Environment variables: `PORT` (default `8787`), `HOST` (default `0.0.0.0`), `DATA_CUBE_API=1`, `CORS_ORIGIN`.

### Controls

| Action | Result |
| --- | --- |
| Drag | Rotate freely, 360° and beyond; the surface follows the cursor |
| `Shift` + drag / `Q` / `E` | Roll around the screen normal |
| Click a face | Smooth quaternion (slerp) focus on that face |
| `1`–`6` | Jump to a face |
| Arrow keys | Fine-tune the orientation |
| `Space` | Pause / resume auto-rotation |
| `R` | Reset the view |
| Mouse wheel / pinch | Disabled — zoom is locked |

The auto-rotation axis precesses slowly so that the top and bottom faces also come to the front over time.

### The Six Faces

| # | Face | View |
| --- | --- | --- |
| 1 | Front | Distribution |
| 2 | Right | Trend |
| 3 | Back | Composition |
| 4 | Left | Correlation |
| 5 | Top | Grouped comparison |
| 6 | Bottom | Data profile |

### Project Structure

```
data-cube/
├── index.html              # Layout and UI
├── css/style.css           # Cyan glass, 3D scene, responsive layout
├── js/
│   ├── config.js           # All tunable parameters in one place
│   ├── utils.js            # Helpers, event bus
│   ├── parsers.js          # Format detection + pluggable parsers
│   ├── analyzer.js         # Column type inference, six-view generation
│   ├── charts.js           # High-DPI Canvas chart engine
│   ├── cube.js             # Quaternion rotation + CSS 3D cube
│   ├── api.js              # Backend adapter (local <-> REST)
│   └── app.js              # UI wiring, imports, dataset state
├── vendor/xlsx.full.min.js # SheetJS 0.20.3, bundled for offline Excel
├── server.js               # Zero-dependency static server + REST stubs
└── package.json
```

### Configuration

Edit `js/config.js` — it is the single source of truth and can be overridden later by `GET /api/config`.

| Key | Default | Meaning |
| --- | --- | --- |
| `cube.glassAlpha` | `0.52` | Cube face opacity |
| `cube.chartAlpha` | `0.86` | Chart fill opacity (more solid than the cube) |
| `cube.coreAlpha` | `0.94` | Opaque core that blocks see-through |
| `cube.dragGain` | `1.55` | Radians-per-pixel gain |
| `cube.damping` | `0.94` | Inertia decay |
| `cube.autoWobble` | `1.15` | Low-frequency precession of the auto-rotation axis |
| `cube.zoomLocked` | `true` | Disable zoom |
| `maxRows` | `30000` | Row limit for imported datasets |
| `api.enabled` | `false` | Switch to remote REST mode |

### Reserved API Ports

`js/api.js` is the only place the UI talks to a server; business code calls `NS.API.*` and never `fetch` directly. With `api.enabled = false` everything runs locally and any failed request falls back to local mode automatically. Flip the switch when a backend is ready — no UI changes needed.

| Route | Status | Purpose |
| --- | --- | --- |
| `GET /api/health` | 200 | Health check |
| `GET /api/config` | 200 | Runtime configuration |
| `GET /api/datasets` | 501 | List datasets |
| `POST /api/datasets` | 501 | Write dataset metadata |
| `POST /api/datasets/upload` | 501 | Upload a file to object storage |
| `GET /api/datasets/:id` | 501 | Read a dataset |
| `DELETE /api/datasets/:id` | 501 | Delete a dataset |
| `POST /api/datasets/:id/charts` | 501 | Server-side chart configuration |
| `POST /api/datasets/:id/export` | 501 | Server-side PNG / PDF export |

`501` routes are intentional stubs in `server.js`; replace them with database / storage / rendering implementations.

### Deployment

This is a **pure static site**. Upload `index.html`, `css/`, `js/`, and `vendor/` to any static host — Cloudflare Pages, GitHub Pages, nginx, or object storage. No server-side runtime is required. Relative paths mean a subdirectory works too.

Two ready-to-share artefacts are generated at the workspace root by `_build_public.cjs`:

- `data-cube-public.zip` / `data-cube-public/` — static bundle with `.nojekyll`, platform analytics removed, no `/api` calls.
- `data-cube-offline.html` — a single ~1 MB file with CSS, all JS and SheetJS inlined. Double-click to open via `file://`, no network needed. This is the easiest way to share with someone who has no account or server.

A hosted demo is available at <https://data-cube-visual.app.workbuddy.host/?sharecode=54K7573FF2> (WorkBuddy-hosted; the full URL including `sharecode` is required, and long-term availability depends on the platform — self-host for a permanent link).

### Extending

| Hook | Use |
| --- | --- |
| `NS.Parsers.register('.ext', fn)` | Add a new file format |
| `NS.hooks` (same as `NS.bus`) | Event bus: `cube:rotate`, `cube:focuschange`, `api:ready`, `api:error`, … |
| `NS.app` | Application controller, datasets and state |
| `NS.CubeMath` | Quaternion / matrix helpers (`qmul`, `qAxis`, `qslerp`, `matrix3d`) |
| `NS.Analyzer`, `NS.Charts` | Custom views and custom chart renderers |

### Privacy & Browser Support

Imported files are parsed locally with `FileReader` / SheetJS and are **never uploaded** unless `api.enabled` is switched on. Nothing is persisted server-side in local mode.

Requires a modern browser with CSS 3D transforms, Canvas 2D, Pointer Events and FileReader (current Chrome, Edge, Firefox, Safari).

### License

Not specified yet — add a `LICENSE` file before publishing. SheetJS in `vendor/` keeps its own license.

---

<a id="zhongwen"></a>
## 中文

### 项目简介

**数据魔方**是一个纯浏览器端、零运行时依赖的数据可视化项目。用 CSS 3D 变换与四元数旋转驱动的六面体，每个面承载一张实时统计图表。导入文件（或直接粘贴文本）后，应用会自动推断列类型，并为同一份数据生成六个互补视图。

所有解析都在**浏览器本地完成**：不需要后端、数据库、构建步骤或账号。仓库自带的极简 Node 静态服务仅用于本地开发与预留 REST 接口，是可选的。

### 功能特性

- **真正的 360° 全向旋转** —— 屏幕轴增量旋转严格跟随鼠标，无角度上限、无万向节锁、拖到立方体外也不会饱和；`Shift + 拖拽` 或 `Q` / `E` 绕屏幕法线滚转。惯性阻尼参考 GitHub `rawify/Trackball.js`。
- **青色玻璃六面，互不透视** —— 半透明面板（不透明度 52%）覆盖在不透明内核上，看不到对面内容；图表填充更实（86%）并采用 12 色系保证可读性。两者都可用滑块调节。
- **九类图表** —— 柱状、条形、折线/面积、环图、散点、分组柱、雷达、相关热力图、摘要卡片，由自研高清 Canvas 2D 引擎绘制。
- **格式覆盖广** —— `.csv` `.tsv` `.txt` `.log` `.xlsx` `.xlsm` `.xls` `.xlsb` `.ods` `.json` `.geojson` `.xml` `.yaml` `.yml` `.md` `.markdown`；支持多选、整页拖拽、粘贴导入、Excel 多工作表切换。SheetJS 已本地化到 `vendor/`，离线也能解析 Excel。
- **两种展示模式** —— 「单数据集」（一份数据生成六个视图）与「多文件分面」（每个面一个文件）。正面还有放大详情图、统计卡片、原始数据预览和 PNG 导出。
- **缩放锁定** —— 尺寸随舞台自适应，滚轮不缩放；空闲或后台标签页会让渲染循环休眠。

### 快速开始

需要 Node.js >= 18（仅用于本地静态服务）。

```bash
cd data-cube
npm run dev        # 等价于 npm start / node server.js
```

打开 <http://localhost:8787/> 即可。内置 96 行示例销售数据，首屏六个面就有内容。

环境变量：`PORT`（默认 `8787`）、`HOST`（默认 `0.0.0.0`）、`DATA_CUBE_API=1`、`CORS_ORIGIN`。

### 操作方式

| 操作 | 效果 |
| --- | --- |
| 拖拽 | 自由旋转，可连续转满 360°，表面跟随鼠标 |
| `Shift` + 拖拽 / `Q` / `E` | 绕屏幕法线滚转 |
| 点击某个面 | 四元数 slerp 平滑聚焦 |
| `1`–`6` | 切换到指定面 |
| 方向键 | 微调姿态 |
| `空格` | 暂停 / 恢复自动旋转 |
| `R` | 复位视角 |
| 滚轮 / 双指捏合 | 已禁用，缩放锁定 |

自动旋转轴会缓慢进动，因此顶面与底面也会周期性转到正面。

### 六个面

| 序号 | 面 | 视图 |
| --- | --- | --- |
| 1 | 前 | 数据分布 |
| 2 | 右 | 趋势变化 |
| 3 | 后 | 构成占比 |
| 4 | 左 | 相关关系 |
| 5 | 上 | 分组对比 |
| 6 | 下 | 数据画像 |

### 目录结构

```
data-cube/
├── index.html              # 页面结构与 UI
├── css/style.css           # 青色玻璃、3D 场景、响应式布局
├── js/
│   ├── config.js           # 全部可调参数集中在此
│   ├── utils.js            # 工具函数、事件总线
│   ├── parsers.js          # 格式探测 + 可插拔解析器
│   ├── analyzer.js         # 列类型推断、六视图生成
│   ├── charts.js           # 高清 Canvas 图表引擎
│   ├── cube.js             # 四元数旋转 + CSS 3D 立方体
│   ├── api.js              # 后端适配层（本地 <-> REST）
│   └── app.js              # UI 装配、导入、数据集状态
├── vendor/xlsx.full.min.js # SheetJS 0.20.3，离线解析 Excel
├── server.js               # 零依赖静态服务 + REST 桩路由
└── package.json
```

### 配置说明

统一修改 `js/config.js`，后续也可由 `GET /api/config` 下发覆盖。

| 参数 | 默认值 | 含义 |
| --- | --- | --- |
| `cube.glassAlpha` | `0.52` | 魔方面板不透明度 |
| `cube.chartAlpha` | `0.86` | 图表填充不透明度（比本体更实） |
| `cube.coreAlpha` | `0.94` | 不透明内核，阻止透视到对面 |
| `cube.dragGain` | `1.55` | 每像素弧度系数 |
| `cube.damping` | `0.94` | 惯性衰减 |
| `cube.autoWobble` | `1.15` | 自动旋转轴的低频进动幅度 |
| `cube.zoomLocked` | `true` | 锁定缩放 |
| `maxRows` | `30000` | 导入行数上限 |
| `api.enabled` | `false` | 切换到远端 REST 模式 |

### 上线预留接口

`js/api.js` 是 UI 与服务端对话的唯一入口：业务代码只调 `NS.API.*`，不直接 `fetch`。`api.enabled = false` 时全部本地运行，任何请求失败都会自动降级为本地模式。后端就绪后把开关打开即可，界面代码无需改动。

| 路由 | 状态 | 用途 |
| --- | --- | --- |
| `GET /api/health` | 200 | 健康检查 |
| `GET /api/config` | 200 | 运行时配置 |
| `GET /api/datasets` | 501 | 数据集列表 |
| `POST /api/datasets` | 501 | 写入数据集元数据 |
| `POST /api/datasets/upload` | 501 | 文件存入对象存储 |
| `GET /api/datasets/:id` | 501 | 读取数据集 |
| `DELETE /api/datasets/:id` | 501 | 删除数据集 |
| `POST /api/datasets/:id/charts` | 501 | 服务端生成六面图表配置 |
| `POST /api/datasets/:id/export` | 501 | 服务端渲染 PNG / PDF |

`501` 是 `server.js` 里刻意保留的桩，接上数据库 / 存储 / 渲染服务时替换即可。

### 部署

这是**纯静态站点**：把 `index.html`、`css/`、`js/`、`vendor/` 上传到任意静态托管即可 —— Cloudflare Pages、GitHub Pages、nginx、对象存储都行，无需服务端运行时。资源都是相对路径，放在子目录也没问题。

工作区根目录的 `_build_public.cjs` 已生成两个可直接分享的产物：

- `data-cube-public.zip` / `data-cube-public/` —— 静态托管包，含 `.nojekyll`，已移除平台统计外链与无用的 `/api` 请求。
- `data-cube-offline.html` —— 约 1 MB 的单文件版，CSS、全部 JS 与 SheetJS 均已内联；双击用 `file://` 打开即可，完全不需要联网。发给没有账号、没有服务器的人最省事。

在线演示：<https://data-cube-visual.app.workbuddy.host/?sharecode=54K7573FF2>（WorkBuddy 平台托管，必须发送含 `sharecode` 的完整链接；长期可用性取决于平台策略，想要永久链接建议自行托管）。

### 扩展方式

| 接口 | 用途 |
| --- | --- |
| `NS.Parsers.register('.ext', fn)` | 新增文件格式 |
| `NS.hooks`（同 `NS.bus`） | 事件总线：`cube:rotate`、`cube:focuschange`、`api:ready`、`api:error` 等 |
| `NS.app` | 应用控制器、数据集与状态 |
| `NS.CubeMath` | 四元数 / 矩阵工具（`qmul`、`qAxis`、`qslerp`、`matrix3d`） |
| `NS.Analyzer`、`NS.Charts` | 自定义视图与自定义图表渲染器 |

### 隐私与浏览器支持

导入的文件由 `FileReader` / SheetJS 在本地解析，**不会上传**；除非把 `api.enabled` 打开。本地模式下服务端不保存任何数据。

需要支持 CSS 3D transforms、Canvas 2D、Pointer Events、FileReader 的现代浏览器（当前版本 Chrome、Edge、Firefox、Safari）。

### 许可

尚未指定，公开前请补充 `LICENSE` 文件。`vendor/` 中的 SheetJS 遵循其自身许可。
