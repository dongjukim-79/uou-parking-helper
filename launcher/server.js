// ─────────────────────────────────────────────────────────────
//  주차등록 자동화 도우미 — 백엔드 (Express + SSE)
// ─────────────────────────────────────────────────────────────
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import QRCode from 'qrcode';
import {
  DATA_DIR, loadConfig, saveConfig, migratePlaintext, resetStore,
  hasSession, clearSession, withSession,
} from './store.js';
import './browser.js';
import { runRegistration, loginAndSaveSession, DISCOUNTS } from '../automation/nicepark.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(ROOT, '.env') });   // NICEPARK_URL·PORT 등. 옛 로그인 정보는 시작할 때 암호화해 가져온다(store.js)

const PORT = Number(process.env.PORT) || 4173;
const BASE_URL = process.env.NICEPARK_URL || 'https://npdc-i.nicepark.co.kr/';

// ── 등록 기록 (성공 차량) ─────────────────────────────────────
const REGISTERED_PATH = path.join(DATA_DIR, 'registered.json');
const normPlate = (s) => String(s).replace(/[\s-]/g, '').trim();
function loadRegistered() {
  try { return JSON.parse(fs.readFileSync(REGISTERED_PATH, 'utf8')); } catch { return {}; }
}
function saveRegistered(obj) { fs.writeFileSync(REGISTERED_PATH, JSON.stringify(obj, null, 2)); }
function markRegistered(plate, discount) {
  const r = loadRegistered();
  r[normPlate(plate)] = { plate, discount, time: new Date().toISOString() };
  saveRegistered(r);
}

// 성공 시 구글시트에도 등록상태 기록 (Apps Script 설정된 경우)
async function postRegisteredToSheet(plate, discount) {
  const { appsScriptUrl } = loadConfig();
  if (!appsScriptUrl) return;
  try {
    await fetch(appsScriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plate, status: '등록완료', discount, time: new Date().toISOString() }),
    });
  } catch (e) {
    log(`⚠️ 시트 상태 기록 실패: ${e.message}`);
  }
}

function getCredentials() {
  const cfg = loadConfig();
  return { id: cfg.niceparkId, pw: cfg.niceparkPw };
}

// ── SSE 콘솔 브로드캐스트 ────────────────────────────────────
const sseClients = new Set();
function broadcast(msg, type = 'log') {
  const ts = new Date().toTimeString().slice(0, 8);
  const line = type === 'log' ? `[${ts}] ${msg}` : msg;
  const payload = JSON.stringify({ type, msg: line });
  for (const res of sseClients) {
    try { res.write(`data: ${payload}\n\n`); } catch {}
  }
}
const log = (m) => broadcast(m, 'log');

// ── CSV 파서 (구글시트 게시 CSV) ─────────────────────────────
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c === '\r') { /* skip */ }
    else field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** 입력 URL을 CSV 내보내기 주소로 정규화 (pubhtml / 일반 공유 URL 자동 변환) */
function toCsvUrl(url) {
  url = (url || '').trim();
  if (!url) return url;
  // 웹에 게시 형식: .../pubhtml... 또는 .../pub?output=html → .../pub?output=csv
  if (/\/pubhtml/.test(url)) return url.replace(/\/pubhtml.*$/, '/pub?output=csv');
  if (/\/pub(\?|$)/.test(url) && !/output=csv/.test(url)) {
    const gid = (url.match(/[?&#]gid=(\d+)/) || [])[1];
    return url.replace(/\/pub.*$/, `/pub?output=csv${gid ? `&gid=${gid}` : ''}`);
  }
  // 일반 공유/편집 URL: /spreadsheets/d/<ID>/edit → /export?format=csv (게시본 /d/e/ 제외)
  const m = url.match(/\/spreadsheets\/d\/(?!e\/)([a-zA-Z0-9-_]+)/);
  if (m) {
    const gid = (url.match(/[?&#]gid=(\d+)/) || [])[1] || '0';
    return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv&gid=${gid}`;
  }
  return url;
}

/**
 * 셀 값에서 차량번호만 추출. 차량번호 형식이 아니면 '' 반환.
 * - "없음", "X", "차 없어요" 등 비차량 응답 제거
 * - "78너 0483"(공백), "울산12가3456"(지역명 포함)도 인식 → 공백 제거한 번호로 정규화
 * - 형식: 숫자 1~3자리 + 한글 1자 + 숫자 4자리
 */
function extractPlate(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.replace(/[\s-]/g, '').match(/\d{1,3}[가-힣]\d{4}/);
  return m ? m[0] : '';
}

/** 구글시트 CSV에서 차량번호 목록 추출 */
async function fetchPlates(rawUrl) {
  if (!rawUrl) return { plates: [], rows: [], error: '구글시트 CSV URL이 설정되지 않았습니다.' };
  const csvUrl = toCsvUrl(rawUrl);
  const resp = await fetch(csvUrl, { redirect: 'follow' });
  if (!resp.ok) return { plates: [], rows: [], error: `시트 조회 실패 (HTTP ${resp.status})` };
  const text = await resp.text();
  // HTML이 돌아오면(게시 형식이 CSV가 아님) 명확히 안내
  const ctype = resp.headers.get('content-type') || '';
  if (/text\/html/i.test(ctype) || /^\s*<(!doctype|html)/i.test(text)) {
    return { plates: [], rows: [],
      error: 'CSV가 아니라 HTML이 반환되었습니다. 시트 "웹에 게시" 시 형식을 CSV로 선택하거나, 편집 URL을 그대로 붙여넣어 주세요.' };
  }
  const grid = parseCsv(text);
  if (grid.length < 1) return { plates: [], rows: [], error: '시트가 비어 있습니다.' };

  const header = grid[0].map((h) => h.trim());
  // 차량번호 컬럼 찾기: '차량' 또는 '번호' 포함, 없으면 두번째 컬럼
  let plateCol = header.findIndex((h) => /차량|번호|car|plate/i.test(h));
  if (plateCol < 0) plateCol = header.length > 1 ? 1 : 0;
  const nameCol = header.findIndex((h) => /이름|성명|성함|방문자|name/i.test(h));
  const statusCol = header.findIndex((h) => /등록상태|상태|status/i.test(h));

  const rows = grid.slice(1).map((r) => ({
    timestamp: r[0] || '',
    plate: extractPlate(r[plateCol] || ''),
    name: nameCol >= 0 ? (r[nameCol] || '').trim() : '',
    sheetStatus: statusCol >= 0 ? (r[statusCol] || '').trim() : '',
  })).filter((r) => r.plate);

  return { plates: rows.map((r) => r.plate), rows, header };
}

// ── 자동화 동시 실행 가드 ────────────────────────────────────
let running = false;

// ── 서버 ─────────────────────────────────────────────────────
const app = express();
// 이 PC의 이 화면에서 온 요청만 받는다(다른 웹페이지가 몰래 부르거나 주소를 속이는 것 차단)
app.use((req, res, next) => {
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
  const { host = '', origin } = req.headers;
  if (!local.test(host) || (origin && origin !== `http://${host}`)) {
    return res.status(403).json({ ok: false, error: '허용되지 않은 접근입니다.' });
  }
  next();
});
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
// 윤고딕 폰트는 public/fonts 에서 제공됨

// 설정 (비밀번호는 절대 클라이언트로 반환하지 않음)
app.get('/api/config', (req, res) => {
  const cfg = loadConfig();
  const cred = getCredentials();
  const { niceparkPw, ...safe } = cfg;
  res.json({ ...safe,
    niceparkPw: '',                                  // 마스킹: 빈 값으로 노출
    hasPwSaved: !!cfg.niceparkPw,
    hasCredentials: !!(cred.id && cred.pw),
    credentialId: cred.id ? maskId(cred.id) : '',
    discounts: Object.keys(DISCOUNTS), baseUrl: BASE_URL });
});
app.post('/api/config', (req, res) => {
  const prev = loadConfig();
  const body = { ...req.body };
  // 비밀번호 칸이 비어 있으면 기존 값 유지(실수로 지워지지 않게)
  if (body.niceparkPw === '' || body.niceparkPw == null) delete body.niceparkPw;
  const cfg = { ...prev, ...body };
  try { saveConfig(cfg); } catch (e) {
    log(`❌ 설정 저장 실패: ${e.message}`);
    return res.json({ ok: false, error: `로그인 정보를 암호화하지 못해 저장하지 않았습니다. ${e.message}` });
  }
  const { niceparkPw, ...safe } = cfg;
  res.json({ ok: true, config: { ...safe, niceparkPw: '', hasPwSaved: !!cfg.niceparkPw } });
});

function maskId(id) {
  if (id.length <= 2) return id[0] + '*';
  return id.slice(0, 2) + '*'.repeat(Math.max(1, id.length - 3)) + id.slice(-1);
}

// 차량번호 목록 (구글시트)
app.get('/api/plates', async (req, res) => {
  try {
    const { sheetCsvUrl } = loadConfig();
    const result = await fetchPlates(sheetCsvUrl);
    if (result.rows) {
      const reg = loadRegistered();
      result.rows = result.rows.map((r) => ({
        ...r,
        registered: !!reg[normPlate(r.plate)] || /등록완료|완료|done/i.test(r.sheetStatus || ''),
      }));
      result.registeredCount = result.rows.filter((r) => r.registered).length;
      result.pendingCount = result.rows.length - result.registeredCount;
    }
    res.json(result);
  } catch (err) {
    res.json({ plates: [], rows: [], error: err.message });
  }
});

// Apps Script 코드 제공 (런처에서 바로 복사용)
app.get('/api/appsscript-code', (req, res) => {
  try {
    const p = path.join(ROOT, 'apps-script', 'Code.gs');
    res.type('text/plain; charset=utf-8').send(fs.readFileSync(p, 'utf8'));
  } catch {
    res.status(404).type('text/plain').send('// Code.gs 파일을 찾을 수 없습니다.');
  }
});

// Apps Script URL 연결 테스트
app.post('/api/appsscript-test', async (req, res) => {
  const url = (req.body?.url || loadConfig().appsScriptUrl || '').trim();
  if (!url) return res.json({ ok: false, error: 'URL이 비어 있습니다.' });
  if (!/^https:\/\/script\.google\.com\/.*\/exec/.test(url)) {
    return res.json({ ok: false, error: "형식이 올바르지 않습니다. '…/exec'로 끝나는 웹 앱 URL이어야 합니다." });
  }
  try {
    const r = await fetch(url, { method: 'GET', redirect: 'follow' });
    const t = await r.text();
    let ok = false;
    try { ok = JSON.parse(t).ok === true; } catch {}
    return res.json({ ok, status: r.status, body: t.slice(0, 120) });
  } catch (e) {
    return res.json({ ok: false, error: e.message });
  }
});

// 등록 기록 초기화
app.post('/api/registered/clear', (req, res) => {
  try { if (fs.existsSync(REGISTERED_PATH)) fs.unlinkSync(REGISTERED_PATH); } catch {}
  log('등록 기록(성공 차량) 초기화됨.');
  res.json({ ok: true });
});

// 전체 초기화 (설정 · 로그인 세션 · 등록 기록)
app.post('/api/reset', (req, res) => {
  if (running) return res.json({ ok: false, error: '실행 중에는 초기화할 수 없습니다.' });
  const removed = resetStore();
  try { if (fs.existsSync(REGISTERED_PATH)) { fs.unlinkSync(REGISTERED_PATH); removed.push('등록 기록'); } } catch {}
  log(`⚠️ 전체 초기화: ${removed.join(', ') || '삭제할 항목 없음'}`);
  broadcast('session-changed', 'event');
  res.json({ ok: true, removed });
});

// QR 생성 (날짜 폴더 + PNG 저장)
app.post('/api/qr', async (req, res) => {
  try {
    const cfg = loadConfig();
    const url = (req.body?.url || cfg.googleFormUrl || '').trim();
    if (!url) return res.json({ ok: false, error: '구글폼 URL이 설정되지 않았습니다. (설정에서 입력)' });

    const date = new Date();
    const ymd = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const folder = path.join(cfg.mainFolder, ymd);
    fs.mkdirSync(folder, { recursive: true });

    const dataUrl = await QRCode.toDataURL(url, { width: 800, margin: 2,
      color: { dark: '#006B3C', light: '#FFFFFF' } });
    const pngPath = path.join(folder, `주차등록QR_${ymd}.png`);
    const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    fs.writeFileSync(pngPath, Buffer.from(base64, 'base64'));

    log(`QR 생성: ${pngPath}`);
    res.json({ ok: true, dataUrl, pngPath, folder, date: ymd, url });
  } catch (err) {
    res.json({ ok: false, error: err.message });
  }
});

// 폴더 열기 (Finder · 파일 탐색기)
app.post('/api/open-folder', (req, res) => {
  const p = req.body?.path;
  if (p && fs.existsSync(p)) {
    execFile(process.platform === 'win32' ? 'explorer.exe' : 'open', [path.resolve(p)], () => {});
    return res.json({ ok: true });
  }
  res.json({ ok: false, error: '폴더가 없습니다.' });
});

// 콘솔 SSE
app.get('/api/console', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: 'log', msg: '콘솔 연결됨.' })}\n\n`);
  sseClients.add(res);
  req.on('close', () => sseClients.delete(res));
});

// 세션 상태/로그인/삭제
app.get('/api/session/status', (req, res) => res.json({ hasSession: hasSession() }));

app.post('/api/session/login', async (req, res) => {
  if (running) return res.json({ ok: false, error: '다른 작업이 실행 중입니다.' });
  running = true;
  const cfg = loadConfig();
  const headless = req.body?.headless ?? cfg.headless;
  log('── 로그인 세션 생성 시작 ──');
  let result;
  try {
    result = await withSession(() => loginAndSaveSession({
      credentials: getCredentials(),
      baseUrl: BASE_URL, headless, onLog: log,
    }));
  } catch (e) {
    result = { ok: false, message: e.message };
  } finally { running = false; }
  broadcast('session-changed', 'event');
  res.json(result);
});

app.post('/api/session/clear', (req, res) => {
  if (running) return res.json({ ok: false, error: '실행 중에는 삭제할 수 없습니다.' });
  const removed = clearSession();
  log(removed ? '로그인 세션 삭제됨.' : '삭제할 세션이 없습니다.');
  broadcast('session-changed', 'event');
  res.json({ ok: true, removed });
});

// 자동화 실행
app.post('/api/run', async (req, res) => {
  if (running) return res.json({ ok: false, error: '이미 실행 중입니다.' });
  const cfg = loadConfig();
  const discount = req.body?.discount || cfg.defaultDiscount;
  const headless = req.body?.headless ?? cfg.headless;
  const skipRegistered = req.body?.skipRegistered ?? cfg.skipRegistered;
  let plates = req.body?.plates;
  let rows = null;

  // plates 미전달 시 구글시트에서 조회
  if (!Array.isArray(plates)) {
    const r = await fetchPlates(cfg.sheetCsvUrl);
    if (r.error) return res.json({ ok: false, error: r.error });
    plates = r.plates; rows = r.rows;
  }
  if (!plates.length) return res.json({ ok: false, error: '등록할 차량번호가 없습니다.' });
  if (!DISCOUNTS[discount]) return res.json({ ok: false, error: `알 수 없는 할인 유형: ${discount}` });
  if (!getCredentials().id || !getCredentials().pw) return res.json({ ok: false, error: 'nicepark 로그인 정보가 없습니다. (설정에서 입력)' });

  // 이미 등록 성공한 차량(로컬 기록 + 시트 등록상태) 건너뛰기
  let skipped = [];
  if (skipRegistered) {
    const reg = loadRegistered();
    const sheetStatus = {};
    if (rows) rows.forEach((r) => { sheetStatus[normPlate(r.plate)] = r.sheetStatus; });
    const isDone = (p) => !!reg[normPlate(p)] || /등록완료|완료/.test(sheetStatus[normPlate(p)] || '');
    const orig = plates;
    plates = orig.filter((p) => !isDone(p));
    skipped = orig.filter((p) => isDone(p));
  }
  if (skipped.length) log(`⏭ 이미 등록된 ${skipped.length}대 건너뜀`);
  if (!plates.length) {
    log('새로 등록할 차량이 없습니다 — 모두 등록 완료 상태입니다.');
    broadcast(JSON.stringify({ total: 0, success: 0, fail: 0, skipped: skipped.length,
      results: [], elapsed: '0초', avgSec: 0 }), 'report');
    return res.json({ ok: true, started: false, count: 0, skipped: skipped.length });
  }

  running = true;
  res.json({ ok: true, started: true, count: plates.length, skipped: skipped.length });
  try {
    const report = await withSession(() => runRegistration({
      plates, discount, headless,
      credentials: getCredentials(),
      baseUrl: BASE_URL, onLog: log,
      onResult: async (r) => {
        if (r.status === 'success') {
          markRegistered(r.plate, discount);
          await postRegisteredToSheet(r.plate, discount);
        }
      },
    }));
    report.skipped = skipped.length;
    broadcast(JSON.stringify(report), 'report');
  } catch (err) {
    log(`❌ 실행 오류: ${err.message}`);
    broadcast(JSON.stringify({ total: plates.length }), 'report');   // 화면의 타이머·버튼을 풀어 준다
  } finally {
    running = false;
    broadcast('session-changed', 'event');
  }
});

// 종료
app.post('/api/exit', (req, res) => {
  log('런처 종료 요청 — 서버를 종료합니다.');
  res.json({ ok: true });
  setTimeout(() => process.exit(0), 400);
});

// 서버 기동 (Electron 메인에서 import 하여 호출 / CLI 직접 실행 시 자동 기동)
export function startServer(port = PORT) {
  try {
    const moved = migratePlaintext();
    if (moved.length) console.log(`평문으로 저장돼 있던 항목을 암호화했습니다: ${moved.join(', ')}`);
  } catch (e) { console.error(`로그인 정보 암호화 실패: ${e.message}`); }
  if (process.env.NICEPARK_PW) {
    console.warn('.env에 로그인 정보가 평문으로 남아 있습니다. 이제 쓰지 않으니 NICEPARK_ID/NICEPARK_PW 줄을 지우세요.');
  }
  return new Promise((resolve, reject) => {
    // 이 PC에서만 접속할 수 있게 127.0.0.1에만 연다
    const server = app.listen(port, '127.0.0.1', () => {
      console.log(`주차등록 자동화 도우미: http://127.0.0.1:${port}`);
      resolve({ server, port });
    });
    server.on('error', reject);
  });
}

const invokedDirectly = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  startServer().catch((e) => {
    console.error(e.code === 'EADDRINUSE' ? `포트 ${PORT}를 이미 쓰고 있습니다(이미 실행 중일 수 있음).` : e);
    process.exit(1);
  });
}
