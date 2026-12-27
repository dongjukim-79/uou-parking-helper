# 주차등록 자동화 도우미

**QR로 모은 차량번호를, 버튼 한 번으로 주차할인 등록까지.**

행사 참석자의 차량번호를 QR과 구글폼으로 모아 [nicepark 웹할인시스템](https://npdc-i.nicepark.co.kr/)에 한 대씩 자동으로 등록하고, 결과를 보고서로 보여 주는 프로그램입니다. Windows와 macOS에서 씁니다.

[![주차등록 자동화 도우미 — QR 생성부터 등록 보고서까지](docs/readme-demo.gif)](https://dongjukim-79.github.io/uou-parking-helper/)

### ▶ [설치와 사용 방법 영상 보기 (3분, 소리·자막)](https://dongjukim-79.github.io/uou-parking-helper/)

설명서를 읽지 않아도 영상만 따라 하면 됩니다. 위 그림은 실제 프로그램을 가상 자료로 돌린 화면이고, 차량번호와 이름은 모두 지어낸 값입니다.

<!-- family:start -->
<!-- cards -->
### 이런 도구도 만들었습니다

<p>
<a href="https://github.com/dongjukim-79/uwin-mcp-dist"><img src="https://dongjukim-79.github.io/uou-design-md/assets/family/uwin.png" width="270" alt="업무를 말로 자동화하고 싶다면 — UWIN MCP"></a>
<a href="https://github.com/dongjukim-79/uou-rule-mcp"><img src="https://dongjukim-79.github.io/uou-design-md/assets/family/rule.png" width="270" alt="규정 조문을 바로 찾고 싶다면 — 울산대 규정 MCP"></a>
<a href="https://github.com/dongjukim-79/pseudonymizer-mcp"><img src="https://dongjukim-79.github.io/uou-design-md/assets/family/pseudo.png" width="270" alt="AI에 명단을 넣기 불안하다면 — 가명화 MCP"></a>
<a href="https://github.com/dongjukim-79/UOU_Event_Helper"><img src="https://dongjukim-79.github.io/uou-design-md/assets/family/event.png" width="270" alt="행사 서류가 산더미라면 — 행사의 여왕"></a>
<a href="https://github.com/dongjukim-79/my-ai-secretary-guide"><img src="https://dongjukim-79.github.io/uou-design-md/assets/family/secretary.png" width="270" alt="내 일을 아는 비서가 필요하다면 — AI 비서 만들기"></a>
<a href="https://github.com/dongjukim-79/agent-cluster-kit"><img src="https://dongjukim-79.github.io/uou-design-md/assets/family/cluster.png" width="270" alt="여러 PC의 AI를 묶고 싶다면 — 에이전트 클러스터"></a>
<a href="https://github.com/dongjukim-79/uou-design-md"><img src="https://dongjukim-79.github.io/uou-design-md/assets/family/design.png" width="270" alt="문서를 학교답게 꾸미려면 — UOU 디자인 문법"></a>
<a href="#함께-만든-도구"><img src="https://dongjukim-79.github.io/uou-design-md/assets/family/all.png" width="270" alt="함께 만든 도구 전체 보기"></a>
</p>
<!-- family:end -->

> **비공식 도구입니다.** 울산대학교나 나이스파크가 만들거나 보증하지 않습니다. 본인에게 발급된 계정으로만, 소속 기관과 nicepark의 이용 조건 안에서 쓰세요.

## 할 수 있는 일

| 단계 | 하는 일 |
|---|---|
| 1. QR 생성 | 구글폼으로 가는 QR을 만들어 저장·A4 인쇄 |
| 2. 번호 확인 | 구글시트에 모인 차량번호를 불러옴. "없음" 같은 답은 빼고, 이미 등록한 차는 ✓ 표시 |
| 3. 할인권 선택 | 1시간 무료 · 5시간/10시간/종일권 유료 · 5시간/10시간 후불권 유료 |
| 4. 주차등록하기 | 로그인 → 번호 입력 → 할인 적용을 한 대씩 자동 처리하고 성공·미발견 대수를 보고 |

뒤 4자리가 같은 차가 여러 대면 전체 번호가 정확히 맞는 차만 고릅니다. 맞는 차를 확정하지 못하면 등록하지 않고 "수동 확인"으로 알려 줍니다.

## 설치

**[최신 버전 내려받기](https://github.com/dongjukim-79/uou-parking-helper/releases/latest)**

### 어려우면 Claude에게 맡기기

[Claude 데스크톱 앱](https://claude.ai/download)의 **코드** 탭(Claude Code)에 아래 글을 붙여 넣으세요.

```text
https://github.com/dongjukim-79/uou-parking-helper 이 프로그램을 내 컴퓨터에 설치해줘~
```

nicepark 아이디와 비밀번호는 Claude에게 알려 주지 말고, 설치가 끝난 뒤 프로그램의 **설정**에 직접 넣으세요.

<details><summary>Claude(AI 도우미)가 따를 설치 순서</summary>

- 사용자에게 nicepark 아이디·비밀번호를 묻거나 대신 입력하지 않는다. 설정 입력은 사용자가 프로그램 화면에서 한다.
- 보안 기능(스마트 앱 컨트롤, SmartScreen, Gatekeeper)을 끄지 않는다. `.exe`가 막히면 소스로 설치한다.
- **Windows**: 저장소 ZIP을 `%USERPROFILE%\UOU-Parking-Helper`에 풀고 그 폴더에서 `cmd /c "설치.bat < nul"`을 실행한다. Node.js가 없으면 설치 파일이 받아 그 폴더 안에 둔다. 바탕화면 아이콘 또는 `시작.bat`으로 시작한다.
- **macOS**: 저장소를 받아 `bash install-mac.command < /dev/null`을 실행한다. Node.js가 없으면 설치 파일이 받아 프로그램 폴더 안에 둔다. `~/Applications/주차등록 자동화 도우미.app`으로 시작한다.
- 확인: 실행한 뒤 `http://127.0.0.1:4173/api/session/status`가 응답하면 성공이다. `npm test`는 가짜 사이트로만 시험하며 실제 사이트에 접속하지 않는다.
</details>

### Windows 10·11

1. `UOU-Parking-Helper-…-win.exe`를 받아 실행합니다. Node.js나 브라우저를 따로 설치할 필요가 없습니다.
2. "Windows의 PC 보호" 창이 뜨면 **추가 정보 → 실행**을 누릅니다. 코드 서명을 하지 않은 프로그램이라 나오는 안내입니다. 파일을 검사하느라 설치 창이 30초쯤 늦게 뜰 수 있습니다.
3. 바탕화면의 **주차등록 자동화 도우미** 아이콘으로 시작합니다.

설치하고 싶지 않으면 `…-win.zip`을 풀고 안의 `주차등록 자동화 도우미.exe`를 실행하세요.

<details><summary>스마트 앱 컨트롤이 실행을 막을 때</summary>

서명하지 않은 `.exe`는 스마트 앱 컨트롤이 켜진 PC에서 막힐 수 있습니다. 보안 기능을 끄지 말고 소스로 실행하세요.

1. 이 저장소의 **Code → Download ZIP**을 받아 압축을 풉니다.
2. `설치.bat`을 한 번 실행한 뒤, 바탕화면 아이콘이나 `시작.bat`으로 시작합니다. 끝낼 때는 `종료.bat`을 씁니다.
</details>

### macOS

1. `UOU-Parking-Helper-…-mac.zip`을 받아 압축을 풉니다.
2. **터미널**을 열어 `bash `(뒤에 한 칸 띄움)를 입력하고, 풀린 폴더의 `install-mac.command`를 터미널 창으로 끌어다 놓은 뒤 Enter를 누릅니다. 필요한 구성요소(Node.js 포함)는 알아서 받습니다.
3. **홈 폴더 > 응용 프로그램**의 **주차등록 자동화 도우미**로 시작합니다. Spotlight 검색으로도 열립니다.

프로그램은 `~/UOU-Parking-Helper`에 설치됩니다. 새 버전도 같은 방법으로 설치하면 설정은 그대로 남습니다.

## 처음 한 번 설정

1. **구글폼**을 만들고 `차량번호`(단답형) 질문을 넣습니다. 이름이 필요하면 `이름`도 넣습니다. 개인정보 수집 동의 문항을 함께 두세요.
2. 폼의 **응답 → Sheets에 연결**로 응답 시트를 만듭니다. 응답이 쌓이는 탭을 맨 앞에 둡니다.
3. 시트에서 **파일 → 공유 → 웹에 게시**를 열어 응답 탭을 **CSV**로 게시하고 주소를 복사합니다.
4. 프로그램의 **설정**에 폼 주소, CSV 주소, nicepark 로그인 정보를 넣고 **설정 저장**을 누릅니다.

시트에 `등록상태`를 자동으로 적고 싶으면 설정 화면의 안내에 따라 [Apps Script](apps-script/Code.gs)를 연결하세요(선택).

## 쓸 때 알아 둘 점

- **차가 주차장에 들어온 뒤에 등록됩니다.** 아직 안 들어온 차는 "미발견"으로 나오니 나중에 다시 실행하세요. 이미 등록한 차는 건너뜁니다.
- **새 행사를 시작할 때는 [등록 기록 초기화]를 먼저 누르세요.** 기록이 행사별로 나뉘지 않아, 지난 행사에서 등록한 차를 이번에도 건너뜁니다.
- **유료 할인권은 비용이 나갑니다.** 처음에는 차 한두 대로, "백그라운드 실행"을 끄고 화면을 보면서 확인하세요.
- nicepark은 할인이 적용돼도 완료 알림을 띄우지 않습니다. 그래서 **오류 알림이 없으면 성공으로 봅니다.** 중요한 행사는 nicepark의 사용 내역과 한 번 맞춰 보세요.
- 윈도우에서는 설치 직후 첫 등록이 1~2분 늦게 시작될 수 있습니다(새 파일 보안 검사). 두 번째부터는 빨라집니다.
- nicepark 화면이 바뀌면 동작하지 않을 수 있습니다.

## 개인정보와 보안

| 무엇 | 어디에, 어떻게 |
|---|---|
| nicepark 아이디·비밀번호, 로그인 세션 | **암호화(AES-256-GCM)해 이 컴퓨터에만** 저장. 암호화 열쇠는 macOS는 키체인, Windows는 로그인 계정으로만 풀리는 형태(DPAPI)로 따로 보관 |
| 등록한 차량번호 | 이 컴퓨터의 `registered.json`(암호화하지 않음). [등록 기록 초기화]로 삭제 |
| 구글폼·시트 | 본인 구글 계정. **웹에 게시한 CSV는 주소를 아는 사람이면 누구나 볼 수 있습니다** |

- 다른 컴퓨터나 다른 사용자 계정으로 파일을 복사하면 로그인 정보가 풀리지 않아 다시 입력해야 합니다.
- 이 암호화는 파일이 밖으로 나갔을 때를 막는 것입니다. 같은 계정으로 로그인한 사람이나 그 계정에서 도는 악성 프로그램까지 막지는 못하니, 공용 PC에서는 다 쓴 뒤 **설정 → 전체 초기화**를 누르세요.
- 등록이 도는 동안에는 자동화 브라우저가 읽을 수 있게 로그인 세션을 잠시 풀어 두고, 끝나면 다시 암호화합니다.
- 프로그램 화면은 이 컴퓨터에서만 열립니다. 차량번호는 구글과 nicepark 말고 다른 곳으로 보내지 않습니다.
- 행사가 끝나면 시트의 **웹 게시를 중지**하고, 응답과 등록 기록을 지우세요.

## 개발

```bash
npm ci
npx playwright install --no-shell chromium
npm start        # http://127.0.0.1:4173
npm test         # 가짜 할인 사이트로 처음부터 끝까지 시험(실제 사이트에 접속하지 않음)
```

```
launcher/     화면(public)과 서버(server.js), 설정 저장(store.js), 암호화(secrets.js)
automation/   nicepark 자동화(Playwright)
electron/     윈도우 앱
apps-script/  구글시트에 등록상태를 적는 스크립트(선택)
tests/        가짜 사이트와 전체 흐름 시험
```

`v1.2.0`처럼 태그를 올리면 GitHub Actions가 윈도우·맥에서 시험하고 배포 파일을 릴리스에 올립니다.

## 라이선스

[MIT](LICENSE). 학교 로고와 글꼴 등은 예외입니다([NOTICE.md](NOTICE.md)).

<!-- family:start -->
## 함께 만든 도구

같은 제작자(Kim DongJu)가 만들어 공개한 도구입니다.

- **[UWIN MCP](https://github.com/dongjukim-79/uwin-mcp-dist)** — UWIN ERP 업무를 AI 앱에 말로 시키는 자동화 도구 — 품의·예산·출장 등 저장까지 · [소개 페이지](https://dongjukim-79.github.io/uwin-mcp-dist/intro.html)
- **[울산대 규정 MCP](https://github.com/dongjukim-79/uou-rule-mcp)** — 울산대학교 현행 규정 전체를 AI에서 조문 근거로 검색·인용하는 MCP 서버 · [소개 페이지](https://dongjukim-79.github.io/uou-rule-mcp/)
- **[가명화 MCP](https://github.com/dongjukim-79/pseudonymizer-mcp)** — 생성형 AI로 민감자료를 다룰 때 개인정보를 내 PC에서 가역 가명화하는 엔진 + MCP 서버 · [소개 페이지](https://dongjukim-79.github.io/pseudonymizer-mcp/)
- **[행사의 여왕](https://github.com/dongjukim-79/UOU_Event_Helper)** — 학교 행사(세미나·공유회·경진대회)의 행정 산출물을 계획부터 결과보고까지 만드는 로컬 웹앱
- **[나만의 AI 비서 만들기](https://github.com/dongjukim-79/my-ai-secretary-guide)** — 프롬프트 하나를 붙여 넣으면 인터뷰부터 시작해 내 업무 비서를 만들어 주는 안내서 · [소개 페이지](https://dongjukim-79.github.io/my-ai-secretary-guide/)
- **[AI 에이전트 클러스터 시작 꾸러미](https://github.com/dongjukim-79/agent-cluster-kit)** — 여러 대의 컴퓨터에 있는 Claude를 지식 저장소와 작업 위임으로 묶는 설계서와 템플릿
- **[UOU 디자인 문법 (정본)](https://github.com/dongjukim-79/uou-design-md)** — 울산대 업무용 화면·문서·홍보물 디자인 규칙(DESIGN-UOU.md)과 학교 로고 SVG
- **[UOU 디자인 문법 · 울리니 공식형](https://github.com/dongjukim-79/uou-design-ulrinee-classic)** — 정본 디자인 문법 + 공식 마스코트 울리니(공식형)
- **[UOU 디자인 문법 · 울리니 모던형](https://github.com/dongjukim-79/uou-design-ulrinee-modern)** — 모던형 디자인 문법 + 공식 마스코트 울리니
<!-- family:end -->
