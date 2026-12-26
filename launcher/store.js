// ─────────────────────────────────────────────────────────────
//  설정(config.json)·로그인 세션(auth.enc) 저장소
//  아이디·비밀번호·세션 쿠키는 암호화해서만 디스크에 남긴다(secrets.js).
// ─────────────────────────────────────────────────────────────
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createVault, writePrivate } from './secrets.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 패키징 시 Electron이 PARKING_DATA_DIR(쓰기 가능 userData)을 지정, 소스 실행은 data/
export const DATA_DIR = process.env.PARKING_DATA_DIR || path.join(ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const CONFIG_PATH = path.join(DATA_DIR, 'config.json');
const AUTH_PLAIN = path.join(DATA_DIR, 'auth.json');  // 자동화 엔진이 읽고 쓰는 자리 — 실행 중에만 존재
const AUTH_ENC = path.join(DATA_DIR, 'auth.enc');
const SECRET_FIELDS = ['niceparkId', 'niceparkPw'];

const vault = createVault(DATA_DIR);

export const DEFAULT_CONFIG = {
  googleFormUrl: '',                 // QR이 가리킬 구글폼 공개 URL
  sheetCsvUrl: '',                   // 구글시트 "웹에 게시(CSV)" URL
  mainFolder: path.join(os.homedir(), 'Documents', '주차등록_QR'),
  defaultDiscount: '1시간 무료',
  headless: false,
  niceparkId: '',                    // 디스크에는 암호문(enc:v1:…)으로만 저장
  niceparkPw: '',
  appsScriptUrl: '',                 // (선택) 구글시트 등록상태 기록용 Apps Script 웹앱 URL
  skipRegistered: true,              // 이미 등록 성공한 차량 건너뛰기
};

function readRaw() {
  try { return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); } catch { return {}; }
}

/** 설정을 읽는다. 로그인 정보는 풀어서 돌려준다(메모리에서만). */
export function loadConfig() {
  const cfg = { ...DEFAULT_CONFIG, ...readRaw() };
  for (const k of SECRET_FIELDS) {
    if (!vault.isEncrypted(cfg[k])) continue;
    // 다른 PC·다른 계정에서 복사해 온 파일이면 풀 수 없다 → 미설정으로 보고 다시 입력받는다
    try { cfg[k] = vault.decrypt(cfg[k]); } catch { cfg[k] = ''; }
  }
  return cfg;
}

function canDecrypt(enc) { try { vault.decrypt(enc); return true; } catch { return false; } }

/** 설정을 저장한다. 로그인 정보를 암호화하지 못하면 저장하지 않고 오류를 던진다. */
export function saveConfig(cfg) {
  const out = { ...cfg };
  const raw = readRaw();
  for (const k of SECRET_FIELDS) {
    if (out[k]) out[k] = vault.encrypt(out[k]);
    // 지금 열쇠를 못 읽어(키체인 잠김 등) 비어 보일 뿐이면 저장된 암호문을 지우지 않는다
    else if (vault.isEncrypted(raw[k]) && !canDecrypt(raw[k])) out[k] = raw[k];
  }
  writePrivate(CONFIG_PATH, JSON.stringify(out, null, 2));
}

/** 이전 버전이 평문으로 남긴 로그인 정보·세션을 암호화본으로 바꾼다. 바꾼 항목 이름을 돌려준다. */
export function migratePlaintext() {
  const done = [];
  const raw = readRaw();
  const { NICEPARK_ID, NICEPARK_PW } = process.env;   // 이전 버전은 .env의 로그인 정보도 썼다
  if (!SECRET_FIELDS.some((k) => raw[k]) && NICEPARK_ID && NICEPARK_PW) {
    saveConfig({ ...loadConfig(), niceparkId: NICEPARK_ID, niceparkPw: NICEPARK_PW });
    done.push('.env의 로그인 정보');
  } else if (SECRET_FIELDS.some((k) => raw[k] && !vault.isEncrypted(raw[k]))) {
    saveConfig(loadConfig());
    done.push('로그인 정보');
  }
  if (fs.existsSync(AUTH_PLAIN)) { sealSession(); done.push('로그인 세션'); }
  return done;
}

// ── 로그인 세션 ──────────────────────────────────────────────
export const hasSession = () => fs.existsSync(AUTH_ENC) || fs.existsSync(AUTH_PLAIN);

export function clearSession() {
  const had = hasSession();
  for (const f of [AUTH_ENC, AUTH_PLAIN]) fs.rmSync(f, { force: true });
  return had;
}

function sealSession() {
  if (!fs.existsSync(AUTH_PLAIN)) return;
  try {
    writePrivate(AUTH_ENC, vault.encrypt(fs.readFileSync(AUTH_PLAIN, 'utf8')));
  } catch (e) {
    console.error(`로그인 세션을 암호화하지 못해 저장하지 않았습니다: ${e.message}`);
  } finally {
    fs.rmSync(AUTH_PLAIN, { force: true });   // 암호화에 실패해도 평문은 남기지 않는다(다시 로그인하면 됨)
  }
}

/** 자동화가 도는 동안만 세션을 풀어 두고, 끝나면(실패해도) 다시 암호화한다. */
export async function withSession(fn) {
  if (fs.existsSync(AUTH_ENC)) {
    try { writePrivate(AUTH_PLAIN, vault.decrypt(fs.readFileSync(AUTH_ENC, 'utf8'))); }
    catch { fs.rmSync(AUTH_ENC, { force: true }); }
  }
  try { return await fn(); } finally { sealSession(); }
}

/** 전체 초기화 — 설정·세션·암호화 열쇠를 모두 지운다. */
export function resetStore() {
  const removed = [];
  if (fs.existsSync(CONFIG_PATH)) { fs.rmSync(CONFIG_PATH, { force: true }); removed.push('설정·로그인 정보'); }
  if (clearSession()) removed.push('로그인 세션');
  vault.destroy();
  return removed;
}
