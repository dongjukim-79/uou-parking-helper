// CLI: 로그인 세션 생성/저장  (npm run login [-- --headed])
// 설정 화면에서 저장한(암호화된) 로그인 정보를 쓴다.
import { loadConfig, withSession } from '../launcher/store.js';
import '../launcher/browser.js';
import { loginAndSaveSession } from './nicepark.js';

const cfg = loadConfig();
const r = await withSession(() => loginAndSaveSession({
  credentials: { id: cfg.niceparkId, pw: cfg.niceparkPw },
  baseUrl: process.env.NICEPARK_URL || 'https://npdc-i.nicepark.co.kr/',
  headless: !process.argv.includes('--headed'),
  onLog: (m) => console.log(m),
}));
console.log(r.ok ? 'OK' : 'FAILED: ' + r.message);
process.exit(r.ok ? 0 : 1);
