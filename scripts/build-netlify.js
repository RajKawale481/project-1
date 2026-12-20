const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist');
fs.mkdirSync(output, { recursive: true });
for (const name of ['index.html','style.css','app.js','aurora.svg']) {
  fs.copyFileSync(path.join(root,'web',name),path.join(output,name));
}
fs.writeFileSync(path.join(output,'hosting.js'),'window.ESPDESK_HOSTED_DEMO = true;\n');
console.log('Netlify demo is ready in dist/');
