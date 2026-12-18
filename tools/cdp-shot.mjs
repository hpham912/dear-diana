// Headless screenshot/clip capture for screenshot.html harness.
// usage: node tools/cdp-shot.mjs <url> <outfile> [waitTitle] [w h]
// clip:  node tools/cdp-shot.mjs <url-with-clip> <outdir> clip-ready
//        writes frame-000.jpg... from window.__frames
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const [url, outfile, waitTitle = 'ready', width = '1280', height = '720'] = process.argv.slice(2);
const chrome = spawn(
  `${process.env.HOME}/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome`,
  ['--headless=new', '--no-sandbox', '--disable-gpu-sandbox',
   '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
   '--remote-debugging-port=9333', `--window-size=${width},${height}`, 'about:blank'],
  { stdio: 'ignore' },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i += 1) {
  try {
    targets = await (await fetch('http://localhost:9333/json')).json();
    if (targets.length) break;
  } catch { /* not up yet */ }
  await sleep(200);
}
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let nextId = 1;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.method === 'Runtime.exceptionThrown') {
    console.log('PAGE-EXC:', JSON.stringify(msg.params).slice(0, 300));
  }
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});
const send = (method, params = {}) => new Promise((resolve) => {
  const id = nextId; nextId += 1;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params }));
});
await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: Number(width), height: Number(height), deviceScaleFactor: 1, mobile: false,
});
await send('Page.navigate', { url });
const deadline = Date.now() + 45000;
let title = '';
while (Date.now() < deadline) {
  const res = await send('Runtime.evaluate', { expression: 'document.title', returnByValue: true });
  title = res.result?.result?.value ?? '';
  if (title.includes(waitTitle)) break;
  await sleep(300);
}
console.log('title:', title);
if (waitTitle === 'clip-ready') {
  const res = await send('Runtime.evaluate', {
    expression: 'JSON.stringify(window.__frames || [])', returnByValue: true,
  });
  const frames = JSON.parse(res.result?.result?.value ?? '[]');
  mkdirSync(outfile, { recursive: true });
  frames.forEach((dataUrl, index) => {
    const base64 = dataUrl.split(',')[1];
    writeFileSync(`${outfile}/frame-${String(index).padStart(3, '0')}.jpg`, Buffer.from(base64, 'base64'));
  });
  console.log('frames:', frames.length, '->', outfile);
} else {
  await sleep(400);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(outfile, Buffer.from(shot.result.data, 'base64'));
  console.log('wrote', outfile);
}
ws.close();
chrome.kill();
