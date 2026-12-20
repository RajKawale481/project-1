const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('demo bridge serves the dashboard and persists workspace data', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'espdesk-test-'));
  const child = spawn(process.execPath, ['server.js', '--demo'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, ESPDESK_DEMO_FILE: path.join(folder, 'state.json'), ESPDESK_PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    const base = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Server startup timed out')), 10000);
      child.stdout.once('data', chunk => {
        clearTimeout(timeout);
        const match = chunk.toString().match(/http:\/\/localhost:(\d+)/);
        match ? resolve('http://127.0.0.1:' + match[1]) : reject(Error('Unexpected server output'));
      });
      child.once('exit', code => { clearTimeout(timeout); reject(Error('Server exited: ' + code)); });
      child.once('error', reject);
    });
    const info = await (await fetch(base + '/api/info')).json();
    assert.equal(info.demo, true);
    assert.equal((await (await fetch(base + '/api/state')).json()).state, null);
    const state = { notes: [{ id: '1', title: 'Hello', body: 'ESP32 ✓' }], tasks: [] };
    const post = (endpoint, data) => fetch(base + '/api/' + endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    });
    assert.equal((await post('state', state)).status, 200);
    assert.deepEqual((await (await fetch(base + '/api/state')).json()).state, state);
    assert.equal((await post('led', { on: true })).status, 200);
    assert.equal((await post('led', { on: 'yes' })).status, 500);
    assert.equal((await post('state', { text: 'x'.repeat(21000) })).status, 500);
    assert.match(await (await fetch(base)).text(), /ESPDesk/);
    assert.equal((await fetch(base + '/app.js')).status, 200);
  } finally {
    child.kill();
    await new Promise(resolve => child.exitCode !== null ? resolve() : child.once('exit', resolve));
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
