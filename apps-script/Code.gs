/**
 * 주차등록 자동화 도우미 — 구글시트 등록상태 기록용 Apps Script
 *
 * [설정 방법]
 * 1) 응답이 쌓이는 구글시트 열기 → 확장 프로그램 → Apps Script
 * 2) 이 파일(Code.gs) 내용을 전부 붙여넣고 저장
 * 3) 배포 → 새 배포 → 유형: '웹 앱'
 *      - 설명: 주차등록 상태기록
 *      - 다음 사용자로 실행: 본인(나)
 *      - 액세스 권한: '모든 사용자'
 *    → 배포 → 권한 승인
 * 4) 표시되는 '웹 앱 URL'(…/exec)을 프로그램 설정의 'Apps Script 웹앱 URL'에 붙여넣기
 *
 * 동작: 프로그램이 차량 등록에 성공하면 이 스크립트로 POST를 보내고,
 *       해당 차량번호 행의 '등록상태' 열에 "등록완료"와 시각을 기록합니다.
 *       '등록상태' 열이 없으면 자동으로 만듭니다.
 */

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.tryLock(10000);
  try {
    var body = JSON.parse(e.postData.contents); // { plate, status, discount, time }
    var plate = norm_(body.plate);
    var status = body.status || '등록완료';

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    var range = sheet.getDataRange();
    var values = range.getValues();
    if (values.length < 1) return json_({ ok: false, error: 'empty sheet' });

    var header = values[0];
    var plateCol = findCol_(header, /차량|번호|car|plate/i);
    if (plateCol < 0) plateCol = header.length > 1 ? 1 : 0;
    var statusCol = findCol_(header, /등록상태|상태|status/i);
    if (statusCol < 0) {
      statusCol = header.length;
      sheet.getRange(1, statusCol + 1).setValue('등록상태');
    }
    var timeCol = findCol_(header, /등록시각|처리시각|등록시간/i);
    if (timeCol < 0) {
      timeCol = (statusCol === header.length) ? statusCol + 1 : header.length;
      sheet.getRange(1, timeCol + 1).setValue('등록시각');
    }

    // 아래에서 위로 검색해 가장 최근(마지막) 일치 행을 표시
    for (var i = values.length - 1; i >= 1; i--) {
      if (norm_(values[i][plateCol]) === plate) {
        sheet.getRange(i + 1, statusCol + 1).setValue(status);
        sheet.getRange(i + 1, timeCol + 1).setValue(body.time || new Date());
        return json_({ ok: true, row: i + 1 });
      }
    }
    return json_({ ok: false, error: 'plate not found', plate: plate });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// 상태 확인용 (브라우저로 열어 동작 확인)
function doGet() {
  return json_({ ok: true, service: 'uou-parking status writer' });
}

function norm_(s) { return String(s == null ? '' : s).replace(/[\s-]/g, '').trim(); }
function findCol_(header, re) {
  for (var i = 0; i < header.length; i++) { if (re.test(String(header[i]))) return i; }
  return -1;
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
