const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const address = 'http://127.0.0.1:4173';
const openRequested = process.argv.includes('--open') && process.platform === 'win32';
function openBrowser() {
  spawn('rundll32.exe', ['url.dll,FileProtocolHandler', address], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

const root = path.join(__dirname, 'public');
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp' };
const server = http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { res.writeHead(400).end(); return; }
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': (types[path.extname(file)] || 'application/octet-stream') + '; charset=utf-8' }).end(data);
  });
});
server.on('error', async err => {
  if (err.code === 'EADDRINUSE' && openRequested) {
    try {
      const response = await fetch(address, {signal: AbortSignal.timeout(2000)});
      if (response.ok && (await response.text()).includes('<title>图寻手记 · 世界地图</title>')) {
        openBrowser(); return;
      }
    } catch { /* Show the original port error below. */ }
  }
  console.error(err.message); process.exitCode = 1;
});
server.listen(4173, '127.0.0.1', () => {
  console.log('图寻手记  ' + address);
  if (openRequested) openBrowser();
});
