#!/bin/bash
# 주차등록 자동화 도우미 설치 (macOS) — 터미널에서 bash install-mac.command
# 여러 번 실행해도 된다. 다시 실행하면 프로그램만 새것으로 바꾸고 설정(data)은 그대로 둔다.
#   설치 위치 바꾸기: PARKING_INSTALL_DIR=/원하는/경로 bash install-mac.command
SRC="$(cd "$(dirname "$0")" && pwd)" || exit 1
DEST="${PARKING_INSTALL_DIR:-$HOME/UOU-Parking-Helper}"
APPS="${PARKING_APPS_DIR:-$HOME/Applications}"
APP="$APPS/주차등록 자동화 도우미.app"
finish() { [ -t 0 ] && read -r -p "Enter를 누르면 닫힙니다..." _; exit "$1"; }
die() { echo; echo "[오류] $1"; finish 1; }

[ -f "$SRC/launcher/server.js" ] || die "압축을 먼저 풀고, 풀린 폴더 안의 설치 파일을 실행하세요."
echo "[1/5] 프로그램 복사 → $DEST"
if [ "$SRC" != "$DEST" ]; then
  mkdir -p "$DEST" || die "설치 폴더를 만들지 못했습니다."
  for d in launcher automation apps-script; do rm -rf "${DEST:?}/$d"; done
  cp -R "$SRC/launcher" "$SRC/automation" "$SRC/apps-script" "$SRC/build" \
        "$SRC/package.json" "$SRC/package-lock.json" "$SRC/install-mac.command" "$DEST/" || die "복사하지 못했습니다."
fi
cd "$DEST" || die "설치 폴더로 이동하지 못했습니다."

echo "[2/5] Node.js 준비"
ok_node() { "$1" -e 'process.exit(parseInt(process.versions.node)>=20?0:1)' >/dev/null 2>&1; }
if ok_node "$DEST/.node/bin/node"; then
  export PATH="$DEST/.node/bin:$PATH"
elif [ -z "$PARKING_FORCE_NODE" ] && command -v node >/dev/null 2>&1 && ok_node "$(command -v node)"; then
  :
else
  # 없으면 공식 배포본을 받아 이 프로그램 폴더 안에만 둔다(관리자 비밀번호 필요 없음, 다른 프로그램에 영향 없음)
  case "$(uname -m)" in arm64) ARCH=arm64 ;; *) ARCH=x64 ;; esac
  BASE="https://nodejs.org/dist/latest-v24.x"
  NTMP="$(mktemp -d)"
  LINE="$(curl -fsSL "$BASE/SHASUMS256.txt" | grep -E " node-v[0-9.]+-darwin-$ARCH\.tar\.gz$" | head -1)"
  [ -n "$LINE" ] || die "Node.js를 받지 못했습니다. 인터넷 연결을 확인하세요."
  curl -fL --progress-bar -o "$NTMP/node.tar.gz" "$BASE/${LINE##* }" || die "Node.js를 받지 못했습니다. 인터넷 연결을 확인하세요."
  [ "$(shasum -a 256 "$NTMP/node.tar.gz" | cut -d' ' -f1)" = "${LINE%% *}" ] || die "받은 Node.js 파일이 온전하지 않습니다. 다시 실행하세요."
  rm -rf "$DEST/.node"; mkdir -p "$DEST/.node"
  tar -xzf "$NTMP/node.tar.gz" -C "$DEST/.node" --strip-components=1 || die "Node.js의 압축을 풀지 못했습니다."
  rm -rf "$NTMP"
  export PATH="$DEST/.node/bin:$PATH"
fi
echo "  Node.js $(node -v)"

echo "[3/5] 구성요소 설치(1~2분)"
npm ci --omit=dev --no-fund --no-audit || die "구성요소를 설치하지 못했습니다. 인터넷 연결을 확인하세요."

echo "[4/5] 자동화용 브라우저(Chromium) 받기"
npx playwright install --no-shell chromium || die "브라우저를 받지 못했습니다. 인터넷 연결을 확인하세요."

echo "[5/5] 응용 프로그램 아이콘 만들기"
mkdir -p "$APPS"; rm -rf "$APP"
osacompile -o "$APP" -e "do shell script \"/bin/bash \" & quoted form of \"$DEST/launcher/start.sh\" & \" --detach\"" || die "아이콘을 만들지 못했습니다."
TMP="$(mktemp -d)"; ICON="$TMP/icon.iconset"; mkdir "$ICON"
for s in 16 32 128 256 512; do
  sips -z $s $s build/icon.png --out "$ICON/icon_${s}x${s}.png" >/dev/null 2>&1
  sips -z $((s*2)) $((s*2)) build/icon.png --out "$ICON/icon_${s}x${s}@2x.png" >/dev/null 2>&1
done
iconutil -c icns "$ICON" -o "$APP/Contents/Resources/applet.icns" 2>/dev/null
rm -f "$APP/Contents/Resources/Assets.car"
/usr/libexec/PlistBuddy -c "Delete :CFBundleIconName" "$APP/Contents/Info.plist" >/dev/null 2>&1
rm -rf "$TMP"
xattr -cr "$APP"; codesign --force -s - "$APP" >/dev/null 2>&1

echo
echo "설치를 마쳤습니다."
echo "  실행: Finder > 홈 > 응용 프로그램(Applications) > '주차등록 자동화 도우미' (Spotlight 검색으로도 열림)"
echo "  지우기: '$DEST' 폴더와 '$APP' 를 휴지통으로 (먼저 프로그램 설정에서 [전체 초기화])"
finish 0
