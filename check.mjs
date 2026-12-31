// 自动复现：加载解压后的 WuPage 扩展，打开本地媒体文档页，采样 <video> 尺寸。
// 用法：node check.mjs /path/to/wupage/dist
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const extension = process.argv[2];
if (!extension) { console.error('usage: node check.mjs <path-to-unpacked-extension>'); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const mp4 = fs.readFileSync(path.join(here, 'media/repro.mp4'));
const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': mp4.length });
  res.end(mp4);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/repro.mp4`;

const context = await chromium.launchPersistentContext(`/tmp/wupage-repro-${Date.now()}`, {
  channel: 'chromium', headless: true, ignoreDefaultArgs: ['--disable-extensions'],
  args: ['--lang=zh-CN', '--enable-unsafe-extension-debugging'], viewport: { width: 1240, height: 800 },
});
let exitCode = 0;
try {
  const cdp = await context.browser().newBrowserCDPSession();
  const { id } = await cdp.send('Extensions.loadUnpacked', { path: path.resolve(extension) });
  await cdp.detach();
  await context.waitForEvent('serviceworker', w => new URL(w.url()).host === id, { timeout: 15000 });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2, null, { timeout: 15000 });
  await page.evaluate(() => { const v = document.querySelector('video'); v.muted = true; v.pause(); });

  const samples = [];
  const t0 = Date.now();
  while (Date.now() - t0 < 15000) {
    samples.push(await page.evaluate(() => {
      const b = document.querySelector('video').getBoundingClientRect();
      return [Math.round(b.width), Math.round(b.height), document.body.getAttribute('style') || ''];
    }));
    await new Promise(r => setTimeout(r, 150));
  }
  const zero = samples.filter(([w, h]) => w === 0 || h === 0).length;
  const sizes = [...new Set(samples.map(([w, h]) => `${w}x${h}`))];
  const bodyStyles = [...new Set(samples.map(s => s[2]))];
  console.log(JSON.stringify({ samples: samples.length, zeroSamples: zero, sizes, bodyStyles }, null, 1));
  if (zero > 0) { console.log('=> REPRODUCED: video collapses to 0x0'); exitCode = 1; }
  else console.log('=> OK: video size stable');
} catch (error) {
  console.error(error); exitCode = 2;
} finally {
  await context.close();
  server.close();
}
process.exit(exitCode);
