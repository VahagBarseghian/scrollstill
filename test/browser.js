/* A few lines that open an installed Chrome or Edge, for the tests only. */
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function find() {
  const e = process.env, w = [e.ProgramFiles, e['ProgramFiles(x86)']].filter(Boolean).flatMap((p) => ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].map((q) => join(p, q)));
  const all = [e.BROWSER_PATH, ...w, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  if (process.platform === 'linux') for (const n of ['google-chrome', 'chromium']) try { all.push(execFileSync('which', [n], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch { /* not this one */ }
  return all.find((p) => p && existsSync(p));
}
const root = fileURLToPath(new URL('..', import.meta.url)), types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp' };
export async function open() {
  const server = createServer((q, a) => { try { const f = join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); const body = readFileSync(f); a.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }).end(body); } catch { a.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const home = mkdtempSync(join(tmpdir(), 'scrollstill-')), child = spawn(find(), ['--headless', '--remote-debugging-port=0', `--user-data-dir=${home}`, '--no-first-run', '--mute-audio', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const address = await new Promise((r) => { let s = ''; child.stderr.on('data', (d) => { s += d; const m = s.match(/listening on (ws:\S+)/); if (m) r(m[1]); }); });
  const ws = new WebSocket(address), waiting = new Map(); let id = 0;
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = ({ data }) => { const m = JSON.parse(data), w = waiting.get(m.id); if (w) { waiting.delete(m.id); if (m.error) w[1](new Error(m.error.message)); else w[0](m.result); } };
  const send = (method, params = {}, sessionId) => new Promise((...w) => { waiting.set(++id, w); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  return {
    async page(path, { reduce = false, script = true, width = 1280, height = 800 } = {}) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }), to = (m, p) => send(m, p, sessionId);
      await to('Page.enable'); await to('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await to('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] });
      if (!script) await to('Emulation.setScriptExecutionDisabled', { value: true });
      await to('Page.navigate', { url: `http://127.0.0.1:${server.address().port}${path}` });
      const run = async (expression) => { const r = await to('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
      const until = async (expression, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms;) { const v = await run(expression).catch(() => null); if (v) return v; await new Promise((r) => setTimeout(r, 60)); } throw new Error(`never came: ${expression}`); };
      return { run, until, media: (reduced) => to('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] }), press: async (key) => { for (const type of ['rawKeyDown', 'keyUp']) await to('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: { ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35 }[key] }); }, close: () => send('Target.closeTarget', { targetId }) };
    },
    async close() {
      const over = new Promise((r) => child.once('exit', r)); send('Browser.close').catch(() => {}); await Promise.race([over, new Promise((r) => setTimeout(r, 4000))]); if (child.exitCode === null) child.kill(); ws.close(); server.close();
      for (let i = 0; i < 10; i++) try { rmSync(home, { recursive: true, force: true }); break; } catch { await new Promise((r) => setTimeout(r, 200)); }
    },
  };
}
