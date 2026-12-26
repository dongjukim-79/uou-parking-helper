// ─────────────────────────────────────────────────────────────
//  Electron 메인 (CommonJS) — 서버를 인프로세스로 띄우고 창으로 로드
//  ※ ESM 서버는 unpack 경로에서 file:// URL로 동적 import (asar/ESM 충돌 회피)
// ─────────────────────────────────────────────────────────────
const { app, BrowserWindow, shell, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

// 데이터 폴더: 쓰기 가능한 userData (auth.json, config.json)
const dataDir = process.env.PARKING_DATA_DIR || path.join(app.getPath('userData'), 'data');
fs.mkdirSync(dataDir, { recursive: true });
// 이름이 '주차등록 런처'이던 1.1 이하의 설정을 한 번 옮겨 온다(평문 로그인 정보는 서버가 시작하며 암호화)
const oldDir = path.join(app.getPath('appData'), '주차등록 런처', 'data');
if (!process.env.PARKING_DATA_DIR && !fs.existsSync(path.join(dataDir, 'config.json'))) {
  for (const f of ['config.json', 'registered.json']) {
    const from = path.join(oldDir, f);
    try { if (fs.existsSync(from)) fs.renameSync(from, path.join(dataDir, f)); } catch {}
  }
  try { fs.rmSync(path.join(oldDir, 'auth.json'), { force: true }); } catch {}
}
process.env.PARKING_DATA_DIR = dataDir;

// 시작 오류를 파일로 남겨 어느 OS에서든 원인 파악 가능하게
const writeErr = (name, e) => {
  try { fs.writeFileSync(path.join(dataDir, name), String((e && e.stack) || e)); } catch {}
};
process.on('uncaughtException', (e) => writeErr('main-error.log', e));
process.on('unhandledRejection', (e) => writeErr('main-error.log', e));

// 패키징 시 Playwright 브라우저는 Resources/pw-browsers 에 동봉됨(extraResources)
if (app.isPackaged) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(process.resourcesPath, 'pw-browsers');
}

const PORT = Number(process.env.PORT) || 4173;
let win = null;

// 소스 루트: asar:false 이므로 패키징/개발 모두 __dirname 상위가 앱 루트
function appRoot() {
  return path.join(__dirname, '..');
}

async function boot() {
  let port = PORT;
  try {
    const serverUrl = pathToFileURL(path.join(appRoot(), 'launcher', 'server.js')).href;
    const { startServer } = await import(serverUrl);
    ({ port } = await startServer(PORT));
  } catch (err) {
    const msg = (err && err.stack) || String(err);
    try { fs.writeFileSync(path.join(dataDir, 'boot-error.log'), msg); } catch {}
    dialog.showErrorBox('주차등록 자동화 도우미 오류', err && err.code === 'EADDRINUSE'
      ? `포트 ${PORT}를 다른 프로그램이 쓰고 있어 시작하지 못했습니다.`
      : '서버를 시작하지 못했습니다.\n\n' + msg);
    app.quit();
    return;
  }

  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: '주차등록 자동화 도우미',
    backgroundColor: '#004D2B',
    autoHideMenuBar: true,
    show: false,
  });
  win.maximize();               // 전체화면(kiosk) 아닌 '화면 꽉 찬 창'
  win.show();
  await win.loadURL(`http://127.0.0.1:${port}`);

  // 외부 http(s) 링크는 시스템 브라우저로, about:blank 인쇄창 등은 허용
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && !url.startsWith(`http://127.0.0.1:${port}`)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  win.on('closed', () => { win = null; });
}

// 두 번 실행하면 이미 떠 있는 창을 앞으로
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(boot);
}
app.on('window-all-closed', () => app.quit());
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) boot(); });
