// 처음부터 끝까지 시험: 가짜 할인 사이트에 실제 자동화를 돌려 등록·미발견·같은 뒤 4자리·암호화를 확인한다.
//   npm test                         소스로 실행한 서버
//   APP_EXE=<설치본 경로> npm test    포장된 앱(윈도우 exe)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startFakeSite, LOGIN } from './fake-site.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'parking-e2e-'));
const site = await startFakeSite();
const PORT = await new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const step = (m) => console.log(`✔ ${m}`);
let child;

const get = (p) => fetch(BASE + p).then((r) => r.json());
const post = (p, b = {}) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
const rawStatus = (headers, method = 'GET', p = '/api/config') => new Promise((r, j) => http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers }, (x) => { x.resume(); r(x.statusCode); }).on('error', j).end());
/** data 폴더의 모든 파일에서 비밀값을 찾는다(크롬 프로필 제외) */
const leaks = (...words) => fs.readdirSync(data).filter((f) => fs.statSync(path.join(data, f)).isFile())
  .filter((f) => words.some((w) => fs.readFileSync(path.join(data, f)).includes(w)));

async function start(extra = {}) {
  const env = { ...process.env, NICEPARK_ID: '', NICEPARK_PW: '', ...extra, PARKING_DATA_DIR: data, NICEPARK_URL: site.url, PORT: String(PORT) };
  child = process.env.APP_EXE
    ? spawn(process.env.APP_EXE, [], { env, stdio: 'inherit' })
    : spawn(process.execPath, ['launcher/server.js'], { cwd: ROOT, env, stdio: 'inherit' });
  for (let i = 0; i < 120; i++) { try { return await get('/api/config'); } catch { await sleep(500); } }
  throw new Error('서버가 뜨지 않음');
}
async function stop() {
  const gone = new Promise((r) => child.once('exit', r));
  await post('/api/exit').catch(() => {});
  await Promise.race([gone, sleep(8000)]);
}
/** 실행하고 SSE로 최종 보고서를 받는다 */
async function run(opts) {
  const ac = new AbortController();
  const sse = await fetch(`${BASE}/api/console`, { signal: ac.signal });
  const r = await post('/api/run', { discount: '1시간 무료', headless: true, ...opts });
  assert.ok(r.ok, r.error);
  const dec = new TextDecoder(); let buf = '';
  const timer = setTimeout(() => ac.abort(), 90000);
  try {
    for await (const chunk of sse.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const ev = JSON.parse(buf.slice(6, i)); buf = buf.slice(i + 2);
        if (ev.type === 'log') console.log('   ', ev.msg);
        if (ev.type === 'report') { await sleep(300); return JSON.parse(ev.msg); }
      }
    }
  } finally { clearTimeout(timer); ac.abort(); }
  throw new Error('보고서를 받지 못함');
}

let failed = null;
try {
  // 1) 이전 버전이 남긴 평문 설정·세션 → 시작하면서 암호화
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ niceparkId: LOGIN.id, niceparkPw: LOGIN.pw, sheetCsvUrl: site.sheetUrl, googleFormUrl: 'https://forms.gle/demo' }));
  fs.writeFileSync(path.join(data, 'auth.json'), JSON.stringify({ cookies: [{ name: 'old', value: 'old-plain-cookie' }], origins: [] }));
  let cfg = await start();
  assert.equal(cfg.hasCredentials, true); assert.equal(cfg.niceparkPw, '');
  assert.deepEqual(leaks(LOGIN.id, LOGIN.pw, 'old-plain-cookie'), []);
  assert.match(JSON.parse(fs.readFileSync(path.join(data, 'config.json'), 'utf8')).niceparkPw, /^enc:v1:/);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(data, 'config.json')).mode & 0o777, 0o600);
  step('평문 로그인 정보·세션이 시작할 때 암호화본으로 바뀜');
  await post('/api/session/clear');

  // 2) 화면에서 새로 저장해도 평문이 남지 않음, 빈 비밀번호는 기존 값 유지
  assert.ok((await post('/api/config', { niceparkId: 'x', niceparkPw: 'wrong-secret-pw' })).ok);
  assert.deepEqual(leaks('wrong-secret-pw'), []);
  assert.ok((await post('/api/config', { niceparkId: LOGIN.id, niceparkPw: LOGIN.pw })).ok);
  assert.ok((await post('/api/config', { niceparkPw: '', skipRegistered: true })).ok);
  assert.equal((await get('/api/config')).hasPwSaved, true);
  step('설정 저장 — 암호문만 기록');

  // 3) 다른 웹페이지·다른 주소로 부르면 거절
  assert.equal(await rawStatus({ Host: 'evil.example' }), 403);
  assert.equal(await rawStatus({ Host: `127.0.0.1:${PORT}`, Origin: 'https://evil.example' }, 'POST', '/api/reset'), 403);
  const lan = Object.values(os.networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal);
  if (lan) await assert.rejects(fetch(`http://${lan.address}:${PORT}/api/config`, { signal: AbortSignal.timeout(3000) }));
  step('다른 사이트·다른 PC에서 온 요청 차단');

  // 4) 차량번호 불러오기: '없음' 제외, 공백·지역명 정리
  const p = await get('/api/plates');
  assert.deepEqual(p.plates, ['12가3456', '34나5678', '56다7890', '78라1234', '90마1234', '23바9999', '45사2468']);
  step('차량번호 7대 불러옴(비차량 응답 제외)');

  // 5) 실제 자동화: 5대가 아니라 정확히 그 6대만 등록, 1대 미발견
  let rep = await run();
  assert.equal(rep.success, 6); assert.equal(rep.fail, 1);
  assert.equal(rep.results.find((x) => x.plate === '23바9999').status, 'notfound');
  assert.deepEqual(site.applied.map((a) => a.plate).sort(), ['12가3456', '34나5678', '45사2468', '56다7890', '78라1234', '90마1234']);
  assert.ok(site.applied.every((a) => a.ticket === '1시간 무료'));
  step('등록 6 · 미발견 1, 뒤 4자리가 같은 세 대 중 맞는 차만 등록');
  assert.deepEqual(leaks(LOGIN.id, LOGIN.pw, 'demo-session-cookie'), []);
  assert.ok(!fs.existsSync(path.join(data, 'auth.json')) && fs.existsSync(path.join(data, 'auth.enc')));
  step('실행 뒤 세션도 암호화본만 남음');

  // 6) 껐다 켜도 저장된 로그인 정보·세션으로 이어서, 이미 등록한 차는 건너뜀
  await stop(); cfg = await start();
  assert.equal(cfg.hasCredentials, true);
  rep = await run();
  assert.equal(rep.skipped, 6); assert.equal(rep.total, 1); assert.equal(site.applied.length, 6);
  step('다시 실행 — 6대 건너뛰고 1대만 재시도');

  // 7) 열쇠 없이(다른 PC로 복사한 셈) 열면 풀리지 않음
  await stop();
  const key = path.join(data, 'key.json'); const saved = fs.readFileSync(key);
  fs.rmSync(key); cfg = await start();
  assert.equal(cfg.hasCredentials, false);
  await stop(); fs.writeFileSync(key, saved); cfg = await start();
  assert.equal(cfg.hasCredentials, true);
  step('열쇠가 없으면 로그인 정보가 풀리지 않음');

  // 8) 전체 초기화
  assert.ok((await post('/api/reset')).ok);
  assert.deepEqual(fs.readdirSync(data).filter((f) => /^(config|registered|key)\.json$|^auth/.test(f)), []);
  step('전체 초기화 — 설정·세션·기록·열쇠 삭제');

  // 9) 예전 방식(.env)의 로그인 정보도 암호화해 가져옴
  await stop(); cfg = await start({ NICEPARK_ID: LOGIN.id, NICEPARK_PW: LOGIN.pw });
  assert.equal(cfg.hasCredentials, true); assert.deepEqual(leaks(LOGIN.id, LOGIN.pw), []);
  await post('/api/reset');
  step('.env의 로그인 정보도 암호화해 가져옴');
} catch (e) { failed = e; console.error(e); }
finally {
  await stop().catch(() => {}); child?.kill(); site.close();
  fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
console.log(failed ? '\n실패' : '\n모두 통과');
process.exit(failed ? 1 : 0);
