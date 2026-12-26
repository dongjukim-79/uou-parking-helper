// ── 주차등록 자동화 도우미 — 프런트엔드 ─────────────────────────
const $ = (s) => document.querySelector(s);
const api = (p, opts) => fetch(p, opts).then((r) => r.json());
// 구글폼 응답 등 바깥에서 온 글자는 반드시 거쳐서 화면에 넣는다
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let config = {};
let selectedDiscount = null;
let lastQr = null;

// ── 뷰 전환 ──────────────────────────────────────────────────
document.querySelectorAll('.tab[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab[data-view]').forEach((b) => { b.classList.remove('active'); b.removeAttribute('aria-current'); });
    btn.classList.add('active'); btn.setAttribute('aria-current', 'page');
    const v = btn.dataset.view;
    document.querySelectorAll('.view').forEach((s) => s.classList.toggle('active', s.dataset.view === v));
  });
});

// ── 콘솔 ─────────────────────────────────────────────────────
const consoleEl = $('#console');
function appendLine(msg) {
  const div = document.createElement('div');
  let cls = 'line';
  if (/✅|완료|성공|저장 완료/.test(msg)) cls = 'ok';
  else if (/⚠️|⏭|건너뜀|없음/.test(msg)) cls = 'warn';
  else if (/❌|오류|실패/.test(msg)) cls = 'err';
  else if (/^===|──/.test(msg)) cls = 'head';
  div.className = cls;
  div.textContent = msg;
  consoleEl.appendChild(div);
  consoleEl.scrollTop = consoleEl.scrollHeight;
}
$('#btnClearConsole').addEventListener('click', () => { consoleEl.innerHTML = ''; });

// ── 등록 보고서 + 실시간 타이머 ──────────────────────────────
const live = { active: false, total: 0, success: 0, fail: 0, skipped: 0, startTs: 0, timer: null, finalElapsed: null, avgSec: null };

function fmtClock(sec) {
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
function renderReport() {
  let timeLine;
  if (live.active) {
    const sec = Math.floor((Date.now() - live.startTs) / 1000);
    const done = live.success + live.fail;
    timeLine = `<div class="report-time running">진행 중 <b>${fmtClock(sec)}</b>${live.total ? ` · ${done}/${live.total}대` : ''}</div>`;
  } else if (live.finalElapsed) {
    timeLine = `<div class="report-time">걸린 시간 <b>${live.finalElapsed}</b>${live.avgSec != null ? ` · 대당 평균 ${live.avgSec}초` : ''}</div>`;
  } else {
    timeLine = `<div class="report-time">대기 중 — [주차등록하기]를 누르면 시작합니다</div>`;
  }
  const skipLine = live.skipped ? `<div class="report-skip">건너뜀 ${live.skipped}대 (이미 등록한 차)</div>` : '';
  $('#reportBox').innerHTML = `
    <h2>등록 보고서${live.active ? ' <span class="badge badge-yellow">실행 중</span>' : ''}</h2>
    <div class="report-stats">
      <div class="stat t"><div class="num">${live.total}</div><div class="lbl">대상</div></div>
      <div class="stat s"><div class="num">${live.success}</div><div class="lbl">성공</div></div>
      <div class="stat f"><div class="num">${live.fail}</div><div class="lbl">실패·미발견</div></div>
    </div>
    ${timeLine}${skipLine}`;
}
function startLiveRun() {
  Object.assign(live, { active: true, total: 0, success: 0, fail: 0, skipped: 0, startTs: Date.now(), finalElapsed: null, avgSec: null });
  if (live.timer) clearInterval(live.timer);
  live.timer = setInterval(renderReport, 500);
  renderReport();
}
function finishLiveRun(rep) {
  live.active = false;
  if (live.timer) { clearInterval(live.timer); live.timer = null; }
  if (rep) {
    if (rep.total != null) live.total = rep.total;
    if (rep.success != null) live.success = rep.success;
    if (rep.fail != null) live.fail = rep.fail;
    if (rep.skipped != null) live.skipped = rep.skipped;
    live.finalElapsed = rep.elapsed || live.finalElapsed;
    live.avgSec = rep.avgSec != null ? rep.avgSec : live.avgSec;
  }
  renderReport();
  $('#btnRun').disabled = false;
  loadPlates();   // 등록완료 상태 칩 갱신
}
// 진행 로그를 파싱해 실시간 카운트 갱신
function parseProgress(msg) {
  if (!live.active) return;
  let m;
  if ((m = msg.match(/대상 (\d+)대/))) { live.total = +m[1]; renderReport(); }
  else if ((m = msg.match(/이미 등록된 (\d+)대/))) { live.skipped = +m[1]; renderReport(); }
  else if (/→ success/.test(msg)) { live.success++; renderReport(); }
  else if (/→ (notfound|fail|ambiguous)/.test(msg) || /→ 오류/.test(msg)) { live.fail++; renderReport(); }
}

function connectConsole() {
  const es = new EventSource('/api/console');
  es.onmessage = (e) => {
    try {
      const { type, msg } = JSON.parse(e.data);
      if (type === 'log') { appendLine(msg); parseProgress(msg); }
      else if (type === 'event' && msg === 'session-changed') refreshSession();
      else if (type === 'report') finishLiveRun(JSON.parse(msg));
    } catch {}
  };
  es.onerror = () => { /* 자동 재연결 */ };
}

// ── 설정 로드 ────────────────────────────────────────────────
async function loadConfig() {
  config = await api('/api/config');
  $('#cfgFormUrl').value = config.googleFormUrl || '';
  $('#cfgCsvUrl').value = config.sheetCsvUrl || '';
  $('#cfgMainFolder').value = config.mainFolder || '';
  $('#cfgAppsUrl').value = config.appsScriptUrl || '';
  $('#cfgHeadless').checked = !!config.headless;
  $('#headlessToggle').checked = !!config.headless;
  $('#skipToggle').checked = config.skipRegistered !== false;

  // 할인 옵션 (실제 사이트 할인권 명칭 6종 그대로 노출)
  const grid = $('#discountGrid'); grid.innerHTML = '';
  const sel = $('#cfgDiscount'); sel.innerHTML = '';
  (config.discounts || []).forEach((d) => {
    const isFree = /무료/.test(d);                       // 무료 / 유료 구분
    const main = d.replace(/\s?(무료|유료)$/, '');        // "5시간 후불권"
    const kind = isFree ? '무료' : '유료';
    const opt = document.createElement('button');
    opt.type = 'button';
    opt.setAttribute('role', 'radio');
    opt.className = 'discount-opt';
    opt.dataset.value = d;
    opt.innerHTML = `<span class="d-name">${main}</span>` +
      `<span class="d-tag ${isFree ? 'free' : 'paid'}">${kind}</span>`;
    opt.addEventListener('click', () => selectDiscount(d));
    grid.appendChild(opt);

    const o = document.createElement('option'); o.value = d; o.textContent = d; sel.appendChild(o);
  });
  sel.value = config.defaultDiscount;
  selectDiscount(config.defaultDiscount);

  // 자격증명 표시
  $('#cfgNiceId').value = config.niceparkId || '';
  $('#cfgNicePw').value = '';
  $('#pwHint').textContent = config.hasPwSaved ? '(암호화 저장됨 — 변경 시에만 입력)' : '(미설정)';
  $('#credLine').textContent = config.hasCredentials
    ? `계정: ${config.credentialId}` : '로그인 정보 없음 — 설정에서 입력';
}

function selectDiscount(d) {
  selectedDiscount = d;
  document.querySelectorAll('.discount-opt').forEach((o) => {
    o.classList.toggle('sel', o.dataset.value === d);
    o.setAttribute('aria-checked', o.dataset.value === d);
  });
}

// ── 세션 상태 ────────────────────────────────────────────────
async function refreshSession() {
  const { hasSession } = await api('/api/session/status');
  const b = $('#sessionStatus');
  b.textContent = hasSession ? '저장됨' : '없음';
  b.className = 'badge ' + (hasSession ? 'badge-on' : 'badge-off');
}

$('#btnLogin').addEventListener('click', async () => {
  $('#btnLogin').disabled = true;
  appendLine('로그인 세션 생성 요청...');
  const r = await api('/api/session/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ headless: $('#headlessToggle').checked }) });
  if (!r.ok) appendLine('❌ ' + (r.error || r.message));
  $('#btnLogin').disabled = false;
});

$('#btnClearSession').addEventListener('click', async () => {
  await api('/api/session/clear', { method: 'POST' });
});

// ── QR 생성 ──────────────────────────────────────────────────
$('#btnQr').addEventListener('click', async () => {
  $('#btnQr').disabled = true;
  const r = await api('/api/qr', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  $('#btnQr').disabled = false;
  if (!r.ok) { appendLine('❌ QR 생성 실패: ' + r.error); alert(r.error); return; }
  lastQr = r;
  $('#qrBox').innerHTML = `<img src="${r.dataUrl}" alt="주차등록 QR" />`;
  $('#qrActions').classList.remove('hidden');
  $('#qrMeta').innerHTML = `저장: ${esc(r.pngPath)}<br>대상: ${esc(r.url)}`;
});

$('#btnQrDownload').addEventListener('click', () => {
  if (!lastQr) return;
  const a = document.createElement('a');
  a.href = lastQr.dataUrl; a.download = `주차등록QR_${lastQr.date}.png`; a.click();
});

$('#btnQrFolder').addEventListener('click', () => {
  if (!lastQr) return;
  api('/api/open-folder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: lastQr.folder }) });
});

$('#btnQrPrint').addEventListener('click', () => {
  if (!lastQr) return;
  const w = window.open('', '_blank');
  w.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>주차등록 QR</title><link rel="stylesheet" href="${location.origin}/fonts.css">
  <style>
    @page { size: A4; margin: 0; }
    /* 정본 Print Rules: 밝은 바탕 + 초록 글자, 시그니처는 하나만 */
    body { font-family: YoonGothic, Pretendard, 'Noto Sans KR', 'Malgun Gothic', sans-serif; text-align:center; margin:0; padding:22mm 15mm; color:#222222; letter-spacing:-.02em; word-break:keep-all; }
    h1 { color:#006B3C; font-size:15mm; font-weight:700; line-height:1.25; letter-spacing:-.03em; margin:0 0 4mm; }
    p.sub { font-size:6.6mm; line-height:1.55; margin:0 0 12mm; }
    img.qr { width:110mm; height:110mm; }
    .steps { margin-top:10mm; font-size:6.6mm; line-height:1.9; }
    img.sign { height:14mm; margin-top:16mm; }
  </style></head><body onload="document.fonts.ready.then(() => window.print())">
    <h1>행사 주차 등록</h1>
    <p class="sub">아래 QR을 스캔하여 차량번호를 등록해 주세요</p>
    <img class="qr" src="${lastQr.dataUrl}" alt="주차등록 QR" />
    <div class="steps">① 휴대폰 카메라로 QR 스캔<br>② 차량번호 전체 입력<br>③ 제출 완료</div>
    <img class="sign" src="${location.origin}/assets/uou-signature-uou-horizontal.svg" alt="울산대학교" />
  </body></html>`);
  w.document.close();
});

// ── 차량번호 새로고침 ────────────────────────────────────────
$('#btnRefresh').addEventListener('click', loadPlates);
async function loadPlates() {
  $('#plateSummary').textContent = '불러오는 중...';
  const r = await api('/api/plates');
  if (r.error) { $('#plateSummary').textContent = '오류: ' + r.error; $('#plateList').innerHTML = ''; return; }
  const total = r.rows ? r.rows.length : r.plates.length;
  const done = r.registeredCount || 0;
  $('#plateSummary').innerHTML = `전체 <b>${total}</b>대 · 등록완료 <b>${done}</b> · 미등록 <b>${total - done}</b>`;
  $('#plateList').innerHTML = (r.rows || []).map((row) =>
    `<span class="plate-chip ${row.registered ? 'done' : 'pending'}">${esc(row.plate)}${row.name ? `<small>${esc(row.name)}</small>` : ''}</span>`).join('');
}

// ── 실행 ─────────────────────────────────────────────────────
$('#btnRun').addEventListener('click', async () => {
  if (!selectedDiscount) { alert('할인 방식을 선택하세요.'); return; }
  if (!confirm(`'${selectedDiscount}' 할인으로 주차등록을 실행할까요?`)) return;
  $('#btnRun').disabled = true;
  startLiveRun();
  const r = await api('/api/run', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ discount: selectedDiscount, headless: $('#headlessToggle').checked, skipRegistered: $('#skipToggle').checked }) });
  // 진행·완료(report)는 SSE로 수신. 시작 실패 시 타이머 정지·버튼 복구.
  if (!r.ok) { appendLine('❌ ' + r.error); alert(r.error); finishLiveRun(null); }
});

// 등록 기록 초기화
$('#btnClearReg').addEventListener('click', async () => {
  if (!confirm('등록 기록을 초기화할까요?\n(다음 실행 시 모든 차량을 다시 등록 시도합니다)')) return;
  await api('/api/registered/clear', { method: 'POST' });
  await loadPlates();
});

// 건너뛰기 토글 변경 시 기본값 저장
$('#skipToggle').addEventListener('change', () => {
  api('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ skipRegistered: $('#skipToggle').checked }) });
});

// ── 설정 저장 ────────────────────────────────────────────────
$('#btnSaveConfig').addEventListener('click', async () => {
  const body = {
    niceparkId: $('#cfgNiceId').value.trim(),
    niceparkPw: $('#cfgNicePw').value,            // 빈 값이면 서버가 기존 유지
    googleFormUrl: $('#cfgFormUrl').value.trim(),
    sheetCsvUrl: $('#cfgCsvUrl').value.trim(),
    appsScriptUrl: $('#cfgAppsUrl').value.trim(),
    mainFolder: $('#cfgMainFolder').value.trim(),
    defaultDiscount: $('#cfgDiscount').value,
    headless: $('#cfgHeadless').checked,
  };
  const r = await api('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) { appendLine('❌ ' + r.error); alert(r.error); return; }
  if (r.ok) {
    config = { ...config, ...r.config };
    $('#cfgSaved').textContent = '저장됨 ✓';
    setTimeout(() => $('#cfgSaved').textContent = '', 2000);
    selectDiscount(config.defaultDiscount);
    $('#headlessToggle').checked = !!config.headless;
    $('#cfgNicePw').value = '';
    // 자격증명 표시 갱신
    const c = await api('/api/config');
    $('#pwHint').textContent = c.hasPwSaved ? '(암호화 저장됨 — 변경 시에만 입력)' : '(미설정)';
    $('#credLine').textContent = c.hasCredentials
      ? `계정: ${c.credentialId}` : '로그인 정보 없음 — 설정에서 입력';
  }
});

// ── Apps Script: 스크립트 복사 / 연결 테스트 ─────────────────
$('#btnCopyScript').addEventListener('click', async () => {
  const msg = $('#appsTestMsg');
  try {
    const code = await fetch('/api/appsscript-code').then((r) => r.text());
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = code; document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); ta.remove();
    }
    msg.textContent = '✓ 복사됨 — Apps Script 편집기에 붙여넣으세요';
    msg.className = 'apps-test-msg ok';
  } catch {
    msg.textContent = '복사 실패 — apps-script/Code.gs 파일을 직접 여세요';
    msg.className = 'apps-test-msg err';
  }
});

$('#btnTestApps').addEventListener('click', async () => {
  const msg = $('#appsTestMsg');
  const url = $('#cfgAppsUrl').value.trim();
  if (!url) { msg.textContent = '먼저 웹 앱 URL을 입력하세요'; msg.className = 'apps-test-msg err'; return; }
  msg.textContent = '테스트 중...'; msg.className = 'apps-test-msg';
  const r = await api('/api/appsscript-test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
  if (r.ok) { msg.textContent = '✓ 연결 성공 — 시트 기록 준비 완료'; msg.className = 'apps-test-msg ok'; }
  else { msg.textContent = '✗ 실패: ' + (r.error || `응답 ${r.status}`); msg.className = 'apps-test-msg err'; }
});

// ── 전체 초기화 ──────────────────────────────────────────────
$('#btnReset').addEventListener('click', async () => {
  if (!confirm('정말 전체 초기화할까요?\n\n· 설정(구글폼/시트 URL, 저장 폴더, 할인 등)\n· 로그인 정보(설정에 저장된 것)\n· 로그인 세션\n· 등록 기록\n\n모두 삭제되며 되돌릴 수 없습니다.')) return;
  const r = await api('/api/reset', { method: 'POST' });
  if (!r.ok) { alert(r.error); return; }
  appendLine('⚠️ 전체 초기화 완료: ' + (r.removed?.length ? r.removed.join(', ') : '삭제할 항목 없음'));
  await loadConfig();
  await refreshSession();
  renderReport();
  $('#plateList').innerHTML = '';
  $('#plateSummary').textContent = '아직 불러오지 않음';
  $('#qrBox').innerHTML = '<span class="qr-empty">QR 미생성</span>';
  $('#qrActions').classList.add('hidden');
  $('#qrMeta').textContent = '';
  alert('전체 초기화 완료.');
});

// ── 종료 ─────────────────────────────────────────────────────
$('#btnExit').addEventListener('click', async () => {
  if (!confirm('프로그램을 종료할까요?')) return;
  await api('/api/exit', { method: 'POST' });
  document.body.innerHTML = '<div class="goodbye">프로그램이 종료되었습니다. 이 창을 닫아 주세요.</div>';
  setTimeout(() => window.close(), 500);
});

// ── 초기화 ───────────────────────────────────────────────────
(async function init() {
  connectConsole();
  await loadConfig();
  await refreshSession();
  renderReport();                       // 보고서 상시 표시(대기 상태)
  if (config.sheetCsvUrl) loadPlates(); // 시트 설정돼 있으면 상태 자동 로드
})();
