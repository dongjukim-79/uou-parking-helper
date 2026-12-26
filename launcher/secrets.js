// ─────────────────────────────────────────────────────────────
//  로그인 정보 암호화 (AES-256-GCM)
//  - 암호문은 data/ 의 파일에, 암호화 열쇠는 운영체제가 지키는 곳에 따로 둔다.
//      macOS  : 로그인 키체인(security)
//      Windows: DPAPI — 지금 로그인한 윈도우 계정으로만 풀리는 형태로 key.json에 보관
//  - 그래서 data 폴더만 복사해 가면(다른 PC·다른 계정·백업) 풀 수 없다.
//  - 열쇠를 쓸 수 없으면 평문으로 저장하지 않고 오류를 낸다.
// ─────────────────────────────────────────────────────────────
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SERVICE = 'uou-parking-helper';
const PREFIX = 'enc:v1:';

// ── 운영체제별 열쇠 보관 ─────────────────────────────────────
const mac = {
  save(id, keyB64) {
    // 열쇠가 프로세스 목록에 보이지 않게 인자가 아니라 표준 입력으로 넘긴다
    execFileSync('/usr/bin/security', ['-i'], {
      input: `add-generic-password -U -a "${id}" -s "${SERVICE}" -w "${keyB64}"\n`,
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    if (mac.load(id) !== keyB64) throw new Error('키체인에 열쇠를 저장하지 못했습니다.');
    return null;
  },
  load(id) {
    return execFileSync('/usr/bin/security',
      ['find-generic-password', '-a', id, '-s', SERVICE, '-w'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  },
  remove(id) {
    execFileSync('/usr/bin/security', ['delete-generic-password', '-a', id, '-s', SERVICE], { stdio: 'ignore' });
  },
};

function dpapi(method, b64) {
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows',
    'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = 'Add-Type -AssemblyName System.Security;'
    + '$b=[Convert]::FromBase64String([Console]::In.ReadLine());'
    + `[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${method}($b,$null,'CurrentUser'))`;
  const out = execFileSync(ps, ['-NoProfile', '-NonInteractive', '-Command', script],
    { input: `${b64}\n`, encoding: 'utf8', windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  if (!out) throw new Error('윈도우 계정 보호(DPAPI)를 쓰지 못했습니다.');
  return out;
}
const win = {
  save: (id, keyB64) => dpapi('Protect', keyB64),
  load: (id, blob) => dpapi('Unprotect', blob),
  remove() {},
};

function backend() {
  if (process.platform === 'darwin') return mac;
  if (process.platform === 'win32') return win;
  throw new Error('이 운영체제에서는 로그인 정보를 암호화해 저장할 수 없습니다(macOS·Windows만 지원).');
}

// ── 보관함 ───────────────────────────────────────────────────
export function createVault(dataDir) {
  const keyFile = path.join(dataDir, 'key.json');
  let cached = null;

  function readKeyInfo() {
    try { return JSON.parse(fs.readFileSync(keyFile, 'utf8')); } catch { return null; }
  }
  function loadKey() {
    if (cached) return cached;
    const info = readKeyInfo();
    if (!info?.id) throw new Error('암호화 열쇠가 없습니다.');
    const key = Buffer.from(backend().load(info.id, info.blob), 'base64');
    if (key.length !== 32) throw new Error('암호화 열쇠가 올바르지 않습니다.');
    cached = key;
    return key;
  }
  function loadOrCreateKey() {
    try { return loadKey(); } catch { /* 없거나 못 여는 열쇠 → 새로 만든다 */ }
    const key = crypto.randomBytes(32);
    const id = crypto.randomUUID();
    const blob = backend().save(id, key.toString('base64'));
    writePrivate(keyFile, JSON.stringify(blob ? { id, blob } : { id }));
    cached = key;
    return key;
  }

  return {
    isEncrypted: (s) => typeof s === 'string' && s.startsWith(PREFIX),
    encrypt(plain) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', loadOrCreateKey(), iv);
      const body = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
      return PREFIX + [iv, c.getAuthTag(), body].map((b) => b.toString('base64')).join(':');
    },
    decrypt(enc) {
      const [iv, tag, body] = enc.slice(PREFIX.length).split(':').map((s) => Buffer.from(s, 'base64'));
      const d = crypto.createDecipheriv('aes-256-gcm', loadKey(), iv, { authTagLength: 16 });
      d.setAuthTag(tag);
      return Buffer.concat([d.update(body), d.final()]).toString('utf8');
    },
    /** 열쇠까지 지운다 — 남은 암호문이 있어도 다시는 풀 수 없다 */
    destroy() {
      const info = readKeyInfo();
      if (info?.id) { try { backend().remove(info.id); } catch {} }
      try { fs.unlinkSync(keyFile); } catch {}
      cached = null;
    },
  };
}

/** 이 계정만 읽을 수 있게(0600) 통째로 바꿔 쓴다. 쓰다 끊겨도 옛 파일이 깨지지 않는다. */
export function writePrivate(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.renameSync(tmp, file);
}
