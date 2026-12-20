const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const args = process.argv.slice(2);
const demo = args.includes('--demo');
const port = args.includes('--port') ? args[args.indexOf('--port') + 1] : null;
if (!demo && !/^COM\d+$/i.test(port || '')) {
  console.error('Usage: node server.js --port COM3 | --demo');
  process.exit(1);
}
const root = path.join(__dirname, 'web');
const demoFile = process.env.ESPDESK_DEMO_FILE || path.join(__dirname, '.demo-state.json');
let worker, waiting = [], failed = false;
if (!demo) {
  worker = spawn('powershell.exe', ['-NoProfile', '-File', path.join(__dirname, 'serial.ps1'), '-Port', port], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  readline.createInterface({ input: worker.stdout }).on('line', line => {
    const item = waiting.shift();
    if (item) { clearTimeout(item.timer); line.startsWith('ERR ') ? item.reject(Error(line.slice(4))) : item.resolve(line); }
  });
  const fail = () => {
    failed = true;
    for (const item of waiting.splice(0)) { clearTimeout(item.timer); item.reject(Error('Serial bridge stopped. Restart the server.')); }
  };
  worker.on('error', fail);
  worker.on('exit', fail);
  worker.stdin.on('error', fail);
}
function serial(command) {
  return new Promise((resolve, reject) => {
    if (failed) return reject(Error('Serial bridge stopped. Restart the server.'));
    const timer = setTimeout(() => {
      failed = true;
      worker.kill();
      for (const item of waiting.splice(0)) { clearTimeout(item.timer); item.reject(Error('Serial timeout. Restart the server.')); }
    }, 15000);
    waiting.push({ resolve, reject, timer });
    worker.stdin.write(command + '\n');
  });
}
async function device(command) {
  if (!demo) return serial(command);
  if (command === 'INFO') return 'INFO ' + JSON.stringify({ chip: 'ESP32 demo', flash: 4194304, heap: 245760, used: fs.existsSync(demoFile) ? fs.statSync(demoFile).size : 0, total: 1500000, led: true, demo: true });
  if (command === 'GET') return 'DATA ' + (fs.existsSync(demoFile) ? fs.readFileSync(demoFile).toString('hex') : '');
  if (command.startsWith('SET ')) { fs.writeFileSync(demoFile, Buffer.from(command.slice(4), 'hex')); return 'OK'; }
  if (/^LED [01]$/.test(command)) return 'OK';
  throw Error('Unknown command');
}
function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
async function body(req) {
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 48000) throw Error('Request too large');
  }
  return JSON.parse(data);
}
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname.startsWith('/api/')) {
      if (req.method === 'POST' && req.headers.origin && !['http://127.0.0.1:8787','http://localhost:8787','http://10.0.2.2:8787'].includes(req.headers.origin)) return send(res, 403, { error: 'Invalid origin' });
      if (url.pathname === '/api/info' && req.method === 'GET') {
        const reply = await device('INFO');
        if (!reply.startsWith('INFO ')) throw Error('Unexpected device response');
        return send(res, 200, { ...JSON.parse(reply.slice(5)), demo });
      }
      if (url.pathname === '/api/state' && req.method === 'GET') {
        const reply = await device('GET');
        if (!reply.startsWith('DATA ')) throw Error('Unexpected device response');
        const hex = reply.slice(5);
        if (!/^(?:[0-9a-f]{2})*$/i.test(hex)) throw Error('Invalid device data');
        return send(res, 200, { state: hex ? JSON.parse(Buffer.from(hex, 'hex').toString('utf8')) : null });
      }
      if (url.pathname === '/api/state' && req.method === 'POST') {
        const value = await body(req);
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid state');
        const bytes = Buffer.from(JSON.stringify(value));
        if (bytes.length > 20000) throw Error('Device storage limit is 20 KB');
        if (await device('SET ' + bytes.toString('hex')) !== 'OK') throw Error('Device could not save');
        return send(res, 200, { ok: true });
      }
      if (url.pathname === '/api/led' && req.method === 'POST') {
        const value = await body(req);
        if (typeof value.on !== 'boolean') throw Error('Invalid LED value');
        if (await device('LED ' + Number(value.on)) !== 'OK') throw Error('Device could not set LED');
        return send(res, 200, { ok: true });
      }
      return send(res, 404, { error: 'Not found' });
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!/^[a-zA-Z0-9.-]+$/.test(name)) return send(res, 404, { error: 'Not found' });
    const file = path.join(root, name);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (error) { send(res, 500, { error: error.message }); }
}).listen(Number(process.env.ESPDESK_PORT || 8787), '127.0.0.1', () => console.log('ESPDesk running at http://localhost:' + server.address().port + ' (' + (demo ? 'demo' : port) + ')'));
process.on('exit', () => { if (worker) worker.kill(); });
