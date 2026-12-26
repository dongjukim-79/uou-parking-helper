// 실제 프로그램 화면을 가상 자료(tests/fake-site.mjs)로 녹화해 README GIF와 설명 영상에 쓸 그림을 만든다.
//   node tools/record_demo.mjs <출력 폴더>   → frames/*.png + frames.json(시각 포함), stills/*.jpg
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { startFakeSite, LOGIN, SHEET } from '../tests/fake-site.mjs';

const out = path.resolve(process.argv[2]);
for (const d of ['frames', 'stills']) { fs.rmSync(path.join(out, d), { recursive: true, force: true }); fs.mkdirSync(path.join(out, d), { recursive: true }); }
SHEET.find((r) => r[0] === '23바9999')[1] = '윤가을';
const site = await startFakeSite();
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'parking-demo-'));
const PORT = 4899, BASE = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, PARKING_DATA_DIR: data, NICEPARK_URL: site.url, PORT: String(PORT) };
delete env.NICEPARK_PW;
const srv = spawn(process.execPath, ['launcher/server.js'], { env, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 40; i++) { try { await fetch(`${BASE}/api/config`); break; } catch { await sleep(200); } }
const post = (p, b) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
await post('/api/config', { niceparkId: LOGIN.id, niceparkPw: LOGIN.pw, sheetCsvUrl: site.sheetUrl, googleFormUrl: 'https://forms.gle/예시', mainFolder: '/tmp/주차등록_QR', headless: true });

const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 1280, height: 760 } });
pg.on('dialog', (d) => d.accept());
await pg.goto(BASE); await sleep(900);
await pg.addStyleTag({ content: '#__c{position:fixed;z-index:99999;width:26px;height:26px;pointer-events:none;left:640px;top:420px;transition:left .65s cubic-bezier(.4,0,.2,1),top .65s cubic-bezier(.4,0,.2,1),transform .12s}#__c.p{transform:scale(.8)}' });
await pg.evaluate(() => { const c = document.createElement('div'); c.id = '__c'; c.innerHTML = '<svg viewBox="0 0 24 24" width="26"><path d="M3 2v18l5-4 3 7 3-1.5-3-6.5h7z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>'; document.body.append(c); document.querySelector('#console').innerHTML = ''; });
const frames = []; const marks = []; let n = 0;
// 화면이 바뀔 때마다 크롬이 보내 주는 그림을 시각과 함께 모은다. 간격 맞추기는 make_gif.py가 한다.
const cdp = await pg.context().newCDPSession(pg);
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  const f = `frames/${String(n++).padStart(4, '0')}.png`; fs.writeFileSync(path.join(out, f), Buffer.from(data, 'base64'));
  frames.push({ f, t: metadata.timestamp }); cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'png', maxWidth: 1280, maxHeight: 760, everyNthFrame: 1 });
const say = (caption, speed = 1) => marks.push({ t: Date.now() / 1000, caption, speed });
const still = (name) => pg.screenshot({ path: path.join(out, `stills/${name}.jpg`), type: 'jpeg', quality: 86 });
const hold = sleep;
async function click(sel) {
  const box = await pg.locator(sel).first().boundingBox();
  await pg.evaluate(([x, y]) => { const c = document.querySelector('#__c'); c.style.left = `${x}px`; c.style.top = `${y}px`; }, [box.x + box.width / 2, box.y + box.height / 2]);
  await sleep(750);
  await pg.evaluate(() => document.querySelector('#__c').classList.add('p')); await sleep(140);
  await pg.evaluate(() => document.querySelector('#__c').classList.remove('p'));
  await pg.locator(sel).first().click();
}
const scrollTo = async (k) => { await pg.evaluate((i) => { const m = document.querySelector('#main'), c = document.querySelectorAll('.view.active .card')[i]; m.scrollTo({ top: c.offsetTop - 24, behavior: 'smooth' }); }, k); await sleep(700); };

say('1단계 · QR을 만들어 참석자에게 알립니다'); await hold(1200);
await click('#btnQr'); await pg.waitForSelector('#qrBox img'); await sleep(200); await still('qr'); await hold(2000);
say('2단계 · 모인 차량번호를 불러옵니다'); await scrollTo(1); await hold(700);
await click('#btnRefresh'); await pg.waitForFunction(() => document.querySelectorAll('.plate-chip').length === 7); await sleep(150); await still('plates'); await hold(2200);
say('3단계 · 할인권을 고릅니다'); await scrollTo(2); await hold(500);
await click('.discount-opt[data-value="5시간 유료"]'); await hold(700);
await click('.discount-opt[data-value="1시간 무료"]'); await still('discount'); await hold(1200);
say('4단계 · [주차등록하기]를 누르면 한 대씩 자동으로 등록합니다', 2.5);
await click('#btnRun');
const t0 = Date.now(); let last = '';
while (Date.now() - t0 < 60000) {
  const st = await pg.evaluate(() => [document.querySelector('#console').childElementCount, !!document.querySelector('.report-box .badge-yellow'), document.querySelector('.report-time')?.textContent].join('|'));
  if (st !== last) { last = st; if (/7\/7|5\/7/.test(st)) await still('running'); }
  if (/\|false\|.*걸린/.test(st)) break;
  await sleep(120);
}
say('끝 · 성공·미발견을 보고서로 확인합니다'); await sleep(500); await scrollTo(1); await still('done'); await hold(3200);
await cdp.send('Page.stopScreencast'); const tEnd = Date.now() / 1000;
// 설정 화면
await pg.click('.tab[data-view="settings"]'); await sleep(200);
await pg.evaluate(() => { document.querySelector('#__c').style.display = 'none'; document.querySelector('#cfgCsvUrl').value = 'https://docs.google.com/spreadsheets/d/e/…/pub?output=csv'; document.querySelector('#console').innerHTML = ''; document.querySelector('#main').scrollTop = 0; });
await still('settings');
// 가상 할인 시스템 화면(자동화 브라우저가 보는 화면)
const p2 = await b.newPage({ viewport: { width: 1000, height: 620 } });
await p2.goto(site.url); await p2.fill('#mf_wfm_body_ibx_empCd', LOGIN.id); await p2.fill('#mf_wfm_body_sct_password', LOGIN.pw); await p2.click('#mf_wfm_body_btn_login');
await p2.waitForSelector('.pad');
const type = async (s) => { for (const c of s) await p2.click(`input[value="${c}"]`); };
await type('3456'); await p2.click('input[value="OK"]'); await p2.waitForFunction(() => document.querySelector('#plate').textContent);
await p2.screenshot({ path: path.join(out, 'stills/site.jpg'), type: 'jpeg', quality: 86 });
await type('1234'); await p2.click('input[value="OK"]'); await p2.waitForSelector('#mf_wfm_body_carListLayer:not([hidden])');
await p2.screenshot({ path: path.join(out, 'stills/multi.jpg'), type: 'jpeg', quality: 86 });
fs.writeFileSync(path.join(out, 'frames.json'), JSON.stringify({ frames, marks, end: tEnd }));
await post('/api/reset', {}); await b.close(); srv.kill(); site.close();
fs.rmSync(data, { recursive: true, force: true }); fs.rmSync('/tmp/주차등록_QR', { recursive: true, force: true });
console.log(`${frames.length}장 · ${(tEnd - marks[0].t).toFixed(1)}초(빨리 감기 전)`);
