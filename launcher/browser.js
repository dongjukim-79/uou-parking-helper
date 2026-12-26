// 자동화 브라우저를 한 벌만 쓴다: 숨김 실행도 별도의 headless shell이 아니라 전체 Chromium의 새 headless로 띄운다.
// (설치 용량이 크게 줄고, 엔진 automation/nicepark.js는 그대로 둔다)
import { chromium } from 'playwright';

const launch = chromium.launch.bind(chromium);
chromium.launch = (opts = {}) => launch({ channel: 'chromium', ...opts });
