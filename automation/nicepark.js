// ─────────────────────────────────────────────────────────────
//  nicepark 웹할인시스템 자동 등록 엔진  (Playwright)
//  대상: https://npdc-i.nicepark.co.kr  (WebSquare 기반)
//
//  selector는 2026-06-15 실제 로그인 탐색으로 확정.
//  ※ [확정] = 라이브 확인됨 / [방어] = 실차 검증 권장(다중매칭·적용확인)
// ─────────────────────────────────────────────────────────────
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// 패키징 시 Electron이 PARKING_DATA_DIR(쓰기 가능 userData)을 지정
const DATA_DIR = process.env.PARKING_DATA_DIR || path.resolve(__dirname, '../data');
const AUTH_PATH = path.join(DATA_DIR, 'auth.json');

// ── 로그인 페이지 [확정] ─────────────────────────────────────
const LOGIN = {
  loginPopupClose: '#mf_btn_bsDtlPppClose',     // "하루 동안 열지 않기"
  idInput: '#mf_wfm_body_ibx_empCd',
  pwInput: '#mf_wfm_body_sct_password',
  submit: '#mf_wfm_body_btn_login',
  logoutMarker: '#mf_wfm_header_btn_logout',     // 로그인 성공 판별
};

// ── 메인(할인적용) 페이지 [확정] ─────────────────────────────
const MAIN = {
  // 공지 팝업 (id에 동적 해시 → 부분 매칭)
  noticeCheckbox: '[id*="wframe_cbx_close_input_0"]',  // "오늘 그만보기"
  noticeClose: '[id*="wframe_btn_close"]',             // "닫기"
  // 알림 모달 확인 ("검색된 차량이 없습니다" 등)
  alertConfirm: '[id*="_wframe_btn_conf"]',            // "확인"
  // 숫자 키패드 (value 고정, id는 동적이라 value로 선택)
  keypad: (v) => `input[type=button][value="${v}"]`,
  keyOK: 'input[type=button][value="OK"]',
  keyDel: 'input[type=button][value="한 글자씩 삭제"]',
  // 할인권 박스 (id 안정, 텍스트로 종류 매칭)
  couponBox: '[id^="mf_wfm_body_gen_dcTkList_"][id$="_discountTkGrp"]',
  // 차량정보 패널 (단일 매칭 시 차량번호 표시) — 텍스트 기반 탐지
};

// ── 주차할인 종류 (실제 사이트 할인권 명칭 = match) ──────────
//  사이트 "사용가능 할인권": 1시간 무료 / 5시간 유료 / 10시간 유료 /
//  종일권 유료 / 5시간 후불권 유료 / 10시간 후불권 유료
export const DISCOUNTS = {
  '1시간 무료':        { match: '1시간 무료' },
  '5시간 유료':        { match: '5시간 유료' },
  '10시간 유료':       { match: '10시간 유료' },
  '종일권 유료':       { match: '종일권 유료' },
  '5시간 후불권 유료':  { match: '5시간 후불권 유료' },
  '10시간 후불권 유료': { match: '10시간 후불권 유료' },
};

const noop = () => {};

// ── 유틸 ─────────────────────────────────────────────────────
/** 차량 전체번호에서 끝 4자리 숫자 ("12가3456" → "3456") */
export function last4(plate) {
  return String(plate).replace(/[^0-9]/g, '').slice(-4);
}
const normPlate = (s) => String(s).replace(/[\s-]/g, '').trim();

// ── 세션 관리 ────────────────────────────────────────────────
export function hasSession() { return fs.existsSync(AUTH_PATH); }
export function clearSession() {
  if (fs.existsSync(AUTH_PATH)) { fs.unlinkSync(AUTH_PATH); return true; }
  return false;
}

/** 보이는 알림(messagebox)이 있으면 메시지를 읽고 확인을 눌러 닫음.
 *  @returns {Promise<string|null>} 알림 메시지(없으면 빈 문자열), 알림 자체가 없으면 null */
async function dismissAlert(page) {
  try {
    const info = await page.evaluate(() => {
      // position:fixed 모달은 offsetParent가 null이라 rect/style로 가시성 판정
      const vis = (e) => {
        if (!e) return false;
        const r = e.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return false;
        const s = getComputedStyle(e);
        return s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.opacity || '1') > 0.05;
      };
      const win = [...document.querySelectorAll('.w2window')].filter(vis)
        .filter((w) => /alert/i.test(w.id) || /messagebox|messageb|msgbox/i.test(w.className))
        .pop(); // 가장 위(마지막)에 뜬 알림
      if (!win) return null;
      const body = win.querySelector('[id$="_body"], .w2window_body');
      const text = (((body && body.innerText) || win.innerText) || '')
        .replace(/\s+/g, ' ').replace(/^알림\s*/, '').replace(/[✕×]/g, '').trim();
      // 보이는 확인/예 버튼의 id (WebSquare 버튼은 Playwright 실제 클릭 필요)
      const btn = [...win.querySelectorAll('input[type=button],button,[role=button]')]
        .filter(vis).find((b) => /확인|예/.test(b.value || b.innerText || b.title || ''));
      return { text, btnId: btn ? btn.id : null };
    });
    if (!info) return null;
    if (info.btnId) {
      await page.click(`#${info.btnId}`, { timeout: 2500 }).catch(async () => {
        await page.evaluate((id) => { const b = document.getElementById(id); if (b) b.click(); }, info.btnId);
      });
      await page.waitForTimeout(400);
    }
    return info.text;
  } catch {
    return null;
  }
}

/** 알림창이 뜰 때까지 잠깐 대기 (떴으면 true) */
async function waitForAlert(page, timeout = 3000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const has = await page.evaluate(() => {
      const vis = (e) => {
        if (!e) return false;
        const r = e.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return false;
        const s = getComputedStyle(e);
        return s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.opacity || '1') > 0.05;
      };
      return [...document.querySelectorAll('.w2window')].some(
        (w) => vis(w) && (/alert/i.test(w.id) || /messageb|msgbox/i.test(w.className)));
    });
    if (has) return true;
    await page.waitForTimeout(150);
  }
  return false;
}

// ── 로그인 ───────────────────────────────────────────────────
async function doLogin(page, { credentials, onLog }) {
  // 로그인 페이지 팝업 닫기
  try {
    const pop = page.locator(LOGIN.loginPopupClose);
    if (await pop.count() && await pop.first().isVisible()) await pop.first().click();
  } catch {}
  onLog('아이디/비밀번호 입력...');
  await page.fill(LOGIN.idInput, credentials.id);
  await page.fill(LOGIN.pwInput, credentials.pw);
  await page.click(LOGIN.submit);
  await page.waitForSelector(LOGIN.logoutMarker, { timeout: 15000 });
}

export async function loginAndSaveSession({
  credentials, baseUrl, headless = true, onLog = noop,
} = {}) {
  if (!credentials?.id || !credentials?.pw) {
    return { ok: false, message: '로그인 정보(.env NICEPARK_ID/PW)가 비어 있습니다.' };
  }
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

  onLog(`브라우저 실행 (headless=${headless})...`);
  const browser = await chromium.launch({ headless });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    onLog(`접속: ${baseUrl}`);
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);
    await doLogin(page, { credentials, onLog });
    await context.storageState({ path: AUTH_PATH });
    onLog(`✅ 로그인 성공 — 세션 저장 완료`);
    return { ok: true, message: '로그인 세션 저장 완료' };
  } catch (err) {
    onLog(`❌ 로그인 실패: ${err.message}`);
    return { ok: false, message: err.message };
  } finally {
    await browser.close();
  }
}

async function newContextWithSession(browser) {
  return fs.existsSync(AUTH_PATH)
    ? browser.newContext({ storageState: AUTH_PATH })
    : browser.newContext();
}

async function ensureLoggedIn(page, { credentials, baseUrl, onLog }) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  if (await page.locator(LOGIN.logoutMarker).count()
      && await page.locator(LOGIN.logoutMarker).first().isVisible().catch(() => false)) {
    onLog('기존 세션 유효 — 로그인 건너뜀 (~8초 경로).');
    return true;
  }
  if (await page.locator(LOGIN.idInput).count()) {
    onLog('세션 없음/만료 — 서버 로그인 수행 (~30초 경로).');
    await doLogin(page, { credentials, onLog });
    return true;
  }
  // 로그인 폼도 로그아웃 버튼도 없으면 약간 더 대기 후 재확인
  await page.waitForTimeout(1500);
  return await page.locator(LOGIN.logoutMarker).count() > 0;
}

// ── 공지 팝업 닫기 ───────────────────────────────────────────
async function dismissNotice(page, onLog) {
  try {
    await page.waitForTimeout(600);
    const cbx = page.locator(MAIN.noticeCheckbox).first();
    if (await cbx.count() && await cbx.isVisible().catch(() => false)) {
      await cbx.check().catch(() => cbx.click().catch(() => {}));
      onLog('공지 팝업: "오늘 그만보기" 선택');
    }
    const close = page.locator(MAIN.noticeClose).first();
    if (await close.count() && await close.isVisible().catch(() => false)) {
      await close.click();
      onLog('공지 팝업 닫기 완료');
    }
  } catch {}
}

// ── 키패드로 4자리 입력 ──────────────────────────────────────
async function enterCode(page, code) {
  // 이전 차량의 알림이 남아있으면 키패드 클릭이 막힘 → 먼저 정리
  await dismissAlert(page).catch(() => {});
  // 이전 입력 제거 (잔여 입력이 남는 경우 대비해 여유 있게 6회)
  const del = page.locator(MAIN.keyDel).first();
  for (let i = 0; i < 6; i++) await del.click({ timeout: 500 }).catch(() => {});
  for (const ch of code) {
    await page.locator(MAIN.keypad(ch)).first().click({ timeout: 1500 });
    await page.waitForTimeout(20);
  }
  await page.locator(MAIN.keyOK).first().click();
}

/** OK 후: 알림(미발견 등) 또는 차량정보 로드 중 먼저 오는 것을 즉시 감지 */
async function waitSearchResult(page, timeout = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const state = await page.evaluate(() => {
      const vis = (e) => {
        if (!e) return false;
        const r = e.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return false;
        const s = getComputedStyle(e);
        return s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.opacity || '1') > 0.05;
      };
      const alert = [...document.querySelectorAll('.w2window')].some(
        (w) => vis(w) && (/alert/i.test(w.id) || /messagebox|messageb|msgbox/i.test(w.className)));
      // 차량정보 로드: 번호판/입차시간 값, 또는 동일4자리 선택 그리드(carGridView)가 뜨면 true
      let loaded = false;
      if (document.querySelector('[id*="carGridView_cell_"]')) loaded = true;
      if (!loaded) {
        for (const e of document.querySelectorAll('div,span,td,p,li,strong,b,nobr')) {
          if (e.children.length > 0) continue;
          const t = (e.innerText || '').trim();
          if (!t) continue;
          if (/\d{1,3}\s?[가-힣]\s?\d{4}/.test(t) || /\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(t)) { loaded = true; break; }
        }
      }
      return { alert, loaded };
    });
    if (state.alert) return 'alert';
    if (state.loaded) return 'loaded';
    await page.waitForTimeout(110);
  }
  return 'timeout';
}

/** 다중 매칭 선택 팝업 처리 [방어: 실차 검증 권장]
 *  OK 후 차량 선택 팝업(그리드)이 뜨면 전체번호 일치 행 클릭 */
async function handleMultiSelect(page, plate, onLog) {
  // 동일 4자리 다건 시 뜨는 WebSquare 그리드(carGridView) 처리.
  // 각 행 차량번호 셀(...carGridView_cell_<row>_<col>, 값은 <nobr>)을 읽어
  // 입력 전체번호와 정확히 일치하는 행의 '선택' 버튼을 클릭.
  const want = normPlate(plate);

  // 현재 페이지의 보이는 번호판 셀 텍스트(순서대로)
  const readPage = () => page.evaluate(() => {
    const vis = (e) => {
      if (!e) return false;
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      const s = getComputedStyle(e);
      return s.display !== 'none' && s.visibility !== 'hidden';
    };
    const plates = [...document.querySelectorAll('[id*="carGridView_cell_"]')]
      .filter((c) => vis(c) && /\d{1,3}\s?[가-힣]\s?\d{4}/.test(c.textContent || ''))
      .map((c) => (c.textContent.match(/\d{1,3}\s?[가-힣]\s?\d{4}/)[0]).replace(/\s/g, ''));
    const nb = document.querySelector('#mf_wfm_body_btnNextCar');
    const nextVisible = !!nb && nb.getBoundingClientRect().width > 0
      && getComputedStyle(nb).display !== 'none' && getComputedStyle(nb).visibility !== 'hidden';
    return { plates, nextVisible };
  });

  const seen = [];
  for (let p = 0; p < 15; p++) {           // 페이지 넘기며 일치 차량 탐색(최대 15p)
    const { plates, nextVisible } = await readPage();
    if (!plates.length && p === 0) return 'none';   // 그리드 없음 = 단일/미발견
    plates.forEach((pl) => { if (!seen.includes(pl)) seen.push(pl); });
    const i = plates.indexOf(want);
    if (i >= 0) {
      try {
        await page.getByRole('button', { name: '선택', exact: true }).nth(i).click({ timeout: 3000 });
      } catch {
        await page.locator('button:has-text("선택")').nth(i).click({ timeout: 3000 }).catch(() => {});
      }
      await page.waitForTimeout(700);
      onLog(`동일 4자리 ${seen.length}건 → 전체번호 일치(${plate}) 차량 선택 (${p + 1}페이지)`);
      return 'selected';
    }
    if (!nextVisible) break;               // 마지막 페이지 → 종료
    await page.locator('#mf_wfm_body_btnNextCar').click({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(900);
  }
  if (!seen.length) return 'none';
  onLog(`⚠️ 동일 4자리 ${seen.length}건 [${seen.join(', ')}] 중 입력(${plate}) 일치 없음 — 수동 확인 필요`);
  return 'ambiguous';
}

/** 화면에 현재 보이는 '전체 번호판' 목록(중복 제거). 오등록 방지 안전검사에 사용.
 *  단일 매칭이면 1개, 선택 팝업이 떠 있으면 여러 개가 잡힘. */
async function getVisiblePlates(page) {
  return page.evaluate(() => {
    const vis = (e) => {
      if (!e) return false;
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      const s = getComputedStyle(e);
      return s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.opacity || '1') > 0.05;
    };
    const set = new Set();
    const add = (t) => { const m = (t || '').match(/\d{1,3}\s?[가-힣]\s?\d{4}/); if (m) set.add(m[0].replace(/\s/g, '')); };
    for (const e of document.querySelectorAll('div,span,td,b,strong,p,li,nobr')) {
      if (e.children.length > 0) continue;
      if (!vis(e)) continue;
      add(e.innerText || e.textContent);
    }
    // 선택 그리드가 떠 있으면 그 후보들도 포함(안전검사가 다건을 인지하도록)
    for (const c of document.querySelectorAll('[id*="carGridView_cell_"]')) { if (vis(c)) add(c.textContent); }
    return [...set];
  });
}

/** (참고용) 차량정보 로드 여부 */
async function isVehicleLoaded(page) {
  return page.evaluate(() => {
    const els = document.querySelectorAll('div,span,td,p,li,strong,b');
    for (const e of els) {
      if (e.children.length > 0) continue;
      const t = (e.innerText || '').trim();
      if (!t) continue;
      if (/\d{1,3}\s?[가-힣]\s?\d{4}/.test(t)) return true;       // 번호판
      if (/\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(t)) return true; // 입차시간
    }
    return false;
  });
}

/** 할인권 적용 [방어: 적용 확인창은 실차 검증 권장] */
async function applyCoupon(page, discount, onLog) {
  const name = DISCOUNTS[discount].match;
  const boxes = page.locator(MAIN.couponBox);
  const n = await boxes.count();
  let clicked = false;
  for (let i = 0; i < n; i++) {
    const t = (await boxes.nth(i).innerText()).replace(/\s+/g, ' ').trim();
    if (t.startsWith(name)) { await boxes.nth(i).click(); clicked = true; break; }
  }
  if (!clicked) return { ok: false, reason: `'${name}' 할인권 버튼을 찾지 못함` };
  // 적용 결과 알림이 뜰 때까지 짧게 대기 (없으면 즉시 진행)
  await waitForAlert(page, 1200);

  // 적용 흐름의 확인창/결과 알림 처리 (검색-없음 알림은 이미 앞 단계에서 걸러짐)
  let msg = await dismissAlert(page);
  // 질문형 확인창("적용하시겠습니까?")이면 한 번 더 결과 알림 수신
  if (msg && /(하시겠|적용할|등록할|선택)/.test(msg)) {
    await waitForAlert(page, 1200);
    msg = await dismissAlert(page);
  }
  if (msg) onLog(`할인 적용 결과: "${msg}"`);

  if (msg && /(완료|적용되었|정상|성공|처리되었)/.test(msg)) return { ok: true, reason: msg };
  if (msg && /(없습니다|없음|실패|초과|중복|불가|오류|이미)/.test(msg)) return { ok: false, reason: msg };
  // 결과 알림이 없으면(조용히 적용) 성공으로 간주 — 미발견은 이미 제외됨
  return { ok: true, reason: msg || '적용됨(결과 알림 없음)' };
}

/** 검색 화면 재동기화 — 미발견/실패 뒤 잔여 상태(알림 오버레이·입력값·패널)가
 *  다음 차량의 검색을 막는 것을 방지. 메인 페이지를 다시 열어 초기 상태로 복귀. */
async function resyncMain(page, baseUrl, onLog) {
  try {
    // 겹쳐 뜬 알림까지 모두 닫기 (최대 3중첩)
    for (let i = 0; i < 3; i++) { if ((await dismissAlert(page)) === null) break; }
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);
    await dismissNotice(page, noop);
  } catch (e) {
    onLog(`⚠️ 화면 재동기화 실패: ${e.message}`);
  }
}

// ── 차량 1대 등록 ────────────────────────────────────────────
async function registerOne(page, { plate, discount, onLog }) {
  const code = last4(plate);
  if (code.length < 4) return { status: 'fail', reason: '차량번호 4자리 추출 실패' };

  await enterCode(page, code);

  // 1) 알림(미발견)이 먼저 오면 즉시 판정, 차량정보가 먼저 로드되면 바로 진행 (3초 고정대기 제거)
  let alertMsg = '';
  const res = await waitSearchResult(page, 2500);
  if (res === 'alert') {
    alertMsg = (await dismissAlert(page)) || '';
    if (/(없습니다|없음|미등록|조회된)/.test(alertMsg)) return { status: 'notfound', reason: alertMsg };
    if (/(실패|오류|불가|초과|중복|이미)/.test(alertMsg)) return { status: 'fail', reason: alertMsg };
    // 정보성 알림이면 닫고 계속 진행
  }

  // 2) 다중 매칭(같은 4자리) → 전체번호 일치 차량 선택
  const multi = await handleMultiSelect(page, plate, onLog);
  if (multi === 'ambiguous') {
    return { status: 'ambiguous', reason: '동일 4자리 다건 중 전체번호 일치 확정 불가 — 수동 확인 필요' };
  }
  await page.waitForTimeout(300);

  // 3) ★오등록 방지 안전검사★ — 화면에 '참가자 전체 번호판'이 유일하게 보일 때만 적용
  const shown = await getVisiblePlates(page);
  const want = normPlate(plate);
  if (shown.length === 0) {
    return { status: 'notfound', reason: alertMsg || '차량정보가 표시되지 않음 (미발견)' };
  }
  if (!(shown.length === 1 && shown[0] === want)) {
    return { status: 'ambiguous',
      reason: `표시된 번호판[${shown.join(', ')}]이 입력(${plate})과 1:1 일치하지 않음 — 수동 확인 필요` };
  }

  // 4) 할인 적용 — 성공은 결과 메시지로만 판정(임의 성공 처리 금지)
  const applied = await applyCoupon(page, discount, onLog);
  return applied.ok
    ? { status: 'success', reason: applied.reason }
    : { status: 'fail', reason: applied.reason };
}

/**
 * 차량 목록 전체 등록.
 * @returns {Promise<{total,success,fail,results}>}
 */
export async function runRegistration({
  plates, discount, headless = true, credentials, baseUrl, onLog = noop, onResult = noop,
}) {
  const results = [];
  const startedAt = Date.now();
  const fmtDur = (ms) => {
    const s = Math.round(ms / 1000);
    return s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`;
  };
  onLog(`=== 주차등록 자동화 시작 ===`);
  onLog(`대상 ${plates.length}대 / 할인: ${discount} / headless=${headless}`);

  const browser = await chromium.launch({ headless });
  try {
    const context = await newContextWithSession(browser);
    const page = await context.newPage();

    const ok = await ensureLoggedIn(page, { credentials, baseUrl, onLog });
    if (!ok) {
      onLog('❌ 로그인 실패 — 자동화 중단');
      return { total: plates.length, success: 0, fail: plates.length, results: [] };
    }
    try { await context.storageState({ path: AUTH_PATH }); } catch {}

    await dismissNotice(page, onLog);

    for (let i = 0; i < plates.length; i++) {
      const plate = plates[i];
      const tag = `[${i + 1}/${plates.length}] ${plate}`;
      try {
        const r = await registerOne(page, { plate, discount, onLog });
        results.push({ plate, ...r });
        const icon = r.status === 'success' ? '✅' : (r.status === 'notfound' ? '🔍' : '⚠️');
        onLog(`${icon} ${tag} → ${r.status}${r.reason ? ' (' + r.reason + ')' : ''}`);
        await onResult({ plate, ...r, index: i, total: plates.length });
        // 미발견/실패 후 잔여 상태가 다음 차량 검색을 막는 것 방지 (마지막 차량은 불필요)
        if (r.status !== 'success' && i < plates.length - 1) {
          onLog('↻ 검색 화면 재동기화...');
          await resyncMain(page, baseUrl, onLog);
        }
      } catch (err) {
        results.push({ plate, status: 'fail', reason: err.message });
        onLog(`❌ ${tag} → 오류: ${err.message}`);
        await onResult({ plate, status: 'fail', reason: err.message, index: i, total: plates.length });
        if (i < plates.length - 1) await resyncMain(page, baseUrl, onLog); // 잔여 모달·상태 정리
      }
    }

    const success = results.filter((r) => r.status === 'success').length;
    const fail = results.length - success;
    const elapsedMs = Date.now() - startedAt;
    const elapsed = fmtDur(elapsedMs);
    const avg = plates.length ? (elapsedMs / plates.length / 1000).toFixed(1) : '0';
    onLog(`=== 완료: 총 ${plates.length}대 · 성공 ${success} · 실패/미발견 ${fail} ===`);
    onLog(`⏱ 소요 시간: ${elapsed} (대당 평균 ${avg}초)`);
    return { total: plates.length, success, fail, results, elapsed, elapsedMs, avgSec: Number(avg) };
  } finally {
    await browser.close();
  }
}
