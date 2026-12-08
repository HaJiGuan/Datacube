/* Data Cube · 零依赖静态服务 + 上线预留 REST 端口
 *
 *   node server.js                 # 默认 http://localhost:8787
 *   PORT=8080 node server.js       # 自定义端口
 *   HOST=127.0.0.1 node server.js  # 仅本机
 *
 * 上线时把下面 STUB 路由换成真实的数据库 / 对象存储 / 图表服务实现即可；
 * 前端只需把 js/config.js 的 api.enabled 设为 true（或让 /api/config 下发），
 * 无需改动任何业务代码。当前桩路由统一返回 501，前端会自动降级为本地模式。
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const API_ENABLED = process.env.DATA_CUBE_API === '1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.map': 'application/json'
};

function send(res, status, body, type) {
  res.writeHead(status, {
    'Content-Type': type || 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': process.env.CORS_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Cache-Control': status === 200 && type && type.indexOf('text/html') >= 0 ? 'no-cache' : 'public, max-age=300',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}
function json(res, status, obj) { send(res, status, JSON.stringify(obj)); }
function stub(res, route) {
  json(res, 501, {
    error: 'NOT_IMPLEMENTED',
    route,
    hint: '这是预留端口：接入数据库 / 对象存储 / 图表服务后替换 server.js 中的 STUB 分支'
  });
}

/* ---------------- 预留 REST 路由 ---------------- */
function handleApi(req, res, pathname) {
  const method = req.method.toUpperCase();
  if (method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,Authorization' }); return res.end(); }

  if (pathname === '/api/health' && method === 'GET') {
    return json(res, 200, { status: 'ok', service: 'data-cube', version: '1.0.0', time: new Date().toISOString() });
  }
  if (pathname === '/api/config' && method === 'GET') {
    return json(res, 200, {
      version: '1.0.0',
      api: { enabled: API_ENABLED, baseURL: '', localPort: PORT },
      formats: ['.csv', '.tsv', '.txt', '.xlsx', '.xls', '.ods', '.json', '.xml', '.yaml', '.md'],
      note: '将 enabled 改为 true 后，前端会调用下列 REST 端口'
    });
  }

  // ---- STUB：上线时替换为真实实现 ----
  if (pathname === '/api/datasets' && method === 'GET') return stub(res, 'GET /api/datasets  → 返回数据集列表');
  if (pathname === '/api/datasets' && method === 'POST') return stub(res, 'POST /api/datasets → 写入数据集元数据');
  if (pathname === '/api/datasets/upload' && method === 'POST') return stub(res, 'POST /api/datasets/upload → 接收文件并存入对象存储');
  const m = pathname.match(/^\/api\/datasets\/([^/]+)(?:\/(charts|export))?$/);
  if (m) {
    if (m[2] === 'charts' && method === 'POST') return stub(res, 'POST /api/datasets/:id/charts → 服务端生成六面图表配置');
    if (m[2] === 'export' && method === 'POST') return stub(res, 'POST /api/datasets/:id/export → 服务端渲染 PNG / PDF');
    if (!m[2] && method === 'GET') return stub(res, 'GET /api/datasets/:id → 读取数据集');
    if (!m[2] && method === 'DELETE') return stub(res, 'DELETE /api/datasets/:id → 删除数据集');
  }
  // -----------------------------------

  return json(res, 404, { error: 'UNKNOWN_API_ROUTE', path: pathname });
}

/* ---------------- 静态资源 ---------------- */
function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch (e) { return json(res, 400, { error: 'BAD_PATH' }); }
  if (rel === '/' || rel === '') rel = '/index.html';
  // 无扩展名的前端路由回退到 index.html
  if (!path.extname(rel)) rel = '/index.html';
  const file = path.resolve(ROOT, '.' + rel);
  if (!file.startsWith(ROOT + path.sep) && file !== path.join(ROOT, 'index.html')) {
    return json(res, 403, { error: 'FORBIDDEN' });
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return json(res, 404, { error: 'NOT_FOUND', path: rel });
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': st.size,
      'Cache-Control': type.indexOf('text/html') >= 0 ? 'no-cache' : 'public, max-age=300',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff'
    });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname.startsWith('/api/')) return handleApi(req, res, pathname);
  serveStatic(req, res, pathname);
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  数据魔方 Data Cube v1.0.0');
  console.log('  本地访问  http://localhost:' + PORT);
  console.log('  健康检查  http://localhost:' + PORT + '/api/health');
  console.log('  接口模式  ' + (API_ENABLED ? 'REMOTE（预留路由已开启）' : 'LOCAL（浏览器内解析）'));
  console.log('');
});
