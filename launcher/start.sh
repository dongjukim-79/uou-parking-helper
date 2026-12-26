#!/bin/bash
# ─────────────────────────────────────────────────────────────
#  주차등록 자동화 도우미 실행 (macOS)
#  1) Node 서버 기동  2) Chrome '화면 꽉 찬 창' 실행  3) 창을 닫으면 서버 정리
#  bash launcher/start.sh            이 터미널에 붙어서 실행
#  bash launcher/start.sh --detach   떼어 놓고 실행(응용 프로그램 아이콘이 쓰는 방식)
# ─────────────────────────────────────────────────────────────
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-4173}"; export PORT
URL="http://127.0.0.1:${PORT}"
DATA="${PARKING_DATA_DIR:-$DIR/data}"
LOG="$DATA/launcher.log"
mkdir -p "$DATA"
cd "$DIR" || exit 1

fail() {
  echo "$(date) ❌ $1" >> "$LOG"
  osascript -e "display alert \"주차등록 자동화 도우미\" message \"$1\"" >/dev/null 2>&1
  exit 1
}

# ── node 찾기 (아이콘으로 실행하면 PATH가 거의 비어 있다) ─────
# 설치 파일이 넣어 둔 것(.node)을 먼저 쓴다
NODE_BIN="$DIR/.node/bin/node"; [ -x "$NODE_BIN" ] || NODE_BIN="$(command -v node)"
for p in "$HOME/.local/bin/node" /opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node; do
  [ -n "$NODE_BIN" ] && break
  [ -x "$p" ] && NODE_BIN="$p"
done
[ -z "$NODE_BIN" ] && NODE_BIN="$(/bin/zsh -lic 'command -v node' 2>/dev/null | tail -1)"
[ -x "$NODE_BIN" ] || fail "프로그램 구성요소(Node.js)를 찾지 못했습니다. install-mac.command를 다시 실행하세요."

# 아이콘(애플릿)이 끝나도 서버가 같이 죽지 않게 새 세션으로 떼어 낸다
if [ "$1" = "--detach" ]; then
  exec "$NODE_BIN" -e 'require("child_process").spawn("/bin/bash",[process.argv[1]],{detached:true,stdio:"ignore"}).unref()' "$DIR/launcher/start.sh"
fi

# ── 서버 기동 (이미 떠 있으면 생략) ──────────────────────────
up() { curl -s -m 2 "$URL/api/session/status" 2>/dev/null | grep -q hasSession; }
SERVER_PID=""
if ! up; then
  "$NODE_BIN" launcher/server.js >> "$LOG" 2>&1 &
  SERVER_PID=$!
  for _ in $(seq 1 50); do up && break; sleep 0.3; done
  if ! up; then
    kill "$SERVER_PID" 2>/dev/null
    fail "서버를 시작하지 못했습니다. 기록: $LOG"
  fi
fi

# ── Chrome(없으면 Edge, 둘 다 없으면 기본 브라우저) ───────────
BROWSER=""
for b in "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
         "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"; do
  [ -x "$b" ] && BROWSER="$b" && break
done
if [ -z "$BROWSER" ]; then open "$URL"; exit 0; fi

# --disable-component-update 등: Chrome이 전용 프로필에 온디바이스 AI 모델(수 GB)을 받지 않게 막는다
# 맥의 크롬은 --start-maximized를 무시하므로, 메뉴 막대와 Dock을 뺀 화면 크기를 읽어 그대로 연다
read -r WX WY WW WH <<< "$(osascript -l JavaScript -e 'ObjC.import("AppKit"); const s = $.NSScreen.mainScreen, f = s.visibleFrame, t = s.frame; [f.origin.x, t.size.height - f.origin.y - f.size.height, f.size.width, f.size.height].map(Math.round).join(" ")' 2>/dev/null)"
"$BROWSER" --app="$URL" --window-position="${WX:-0},${WY:-0}" --window-size="${WW:-1440},${WH:-900}" \
  --user-data-dir="$DATA/.chrome-profile" --no-first-run --no-default-browser-check \
  --disable-component-update \
  --disable-features=OptimizationGuideOnDeviceModel,OptimizationHints,OptimizationHintsFetching >/dev/null 2>&1

# 창이 닫히면 이 스크립트가 띄운 서버만 정리
[ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null
exit 0
