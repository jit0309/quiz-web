/**
 * 관리자 모드용 Apps Script 코드 (참고용 사본 — 실제 코드는 Google Apps Script 프로젝트에 있다).
 *
 * 적용 방법
 * 1) 프로젝트 설정 > 스크립트 속성에 아래 두 값을 추가
 *      ADMIN_EMAILS = 관리자 이메일을 쉼표로 구분 (예: a@khu.ac.kr,b@khu.ac.kr)
 *      CLIENT_ID    = index.html의 Google 클라이언트 ID
 * 2) 기존 doPost를 이 파일의 doPost로 교체하고 verifyAdmin_/adminRows_를 추가
 *    (doGet은 건드리지 않음)
 * 3) 배포 > 배포 관리 > 연필 > 새 버전 > 배포
 *    ※ 외부 요청(UrlFetchApp) 권한 승인 창이 한 번 뜬다. 승인해야 동작한다.
 */

function doPost(e) {
  const data = JSON.parse(e.postData.contents);

  // 관리자 조회 요청
  // 예외가 나도 JSON으로 답해야 브라우저가 응답을 읽을 수 있다(오류 페이지는 CORS 헤더가 없다)
  if (data.action === 'adminRows') {
    try { return adminRows_(data); }
    catch (err) { return json_({ status: 'error', message: String(err) }); }
  }

  // 메인 화면 댓글 등록
  if (data.action === 'comment') {
    try { return addComment_(data); }
    catch (err) { return json_({ status: 'error', message: String(err) }); }
  }

  // 이하 기존 결과 저장 로직 (변경 없음)
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  if (sheet.getLastRow() === 0)
    sheet.appendRow(['시간','닉네임','이메일','구글ID','시험','점수','총문제','정답률','틀린문항']);
  const newRow = sheet.getLastRow() + 1;
  sheet.appendRow([
    data.time, data.nickname, data.email, data.googleId,
    data.exam, data.score, data.total, data.rate,
    data.wrong || ''
  ]);
  sheet.getRange(newRow, 6, 1, 3).setNumberFormat('0');
  return json_({ status: 'ok' });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Google ID 토큰을 검증하고 이메일을 반환. 실패하면 null.
function verifyAdmin_(idToken) {
  if (!idToken) return null;
  const props = PropertiesService.getScriptProperties();
  const res = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
    { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return null;
  const info = JSON.parse(res.getContentText());
  if (info.aud !== props.getProperty('CLIENT_ID')) return null;
  if (String(info.email_verified) !== 'true') return null;
  return String(info.email).toLowerCase();
}

// 관리자에게만 집계용 행을 돌려준다. 이메일·닉네임·구글ID는 포함하지 않는다.
function adminRows_(data) {
  let email;
  try { email = verifyAdmin_(data.idToken); }
  catch (err) { return json_({ status: 'error', message: String(err) }); }
  if (!email) return json_({ status: 'unauthorized' });

  const allowed = (PropertiesService.getScriptProperties().getProperty('ADMIN_EMAILS') || '')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (allowed.indexOf(email) === -1) return json_({ status: 'forbidden' });

  const values = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet().getDataRange().getValues();
  if (values.length < 2) return json_({ status: 'ok', email: email, rows: [] });
  const h = {};
  values[0].forEach(function (name, i) { h[String(name).trim()] = i; });
  const rows = values.slice(1).map(function (r) {
    const t = r[h['시간']];
    return {
      time:  t instanceof Date ? t.toISOString() : String(t),
      exam:  r[h['시험']],
      score: r[h['점수']],
      total: r[h['총문제']],
      wrong: String(r[h['틀린문항']] == null ? '' : r[h['틀린문항']])
    };
  });
  return json_({ status: 'ok', email: email, rows: rows });
}

// 랭킹 조회용 (index.html의 fetchRankData가 GET으로 호출).
// 랭킹 계산에 필요한 열만 돌려주고 이메일은 포함하지 않는다.
function doGet(e) {
  if (e && e.parameter && e.parameter.action === 'comments') return listComments_();
  const values = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet().getDataRange().getValues();
  if (values.length < 2) return json_([]);
  const h = {};
  values[0].forEach(function (name, i) { h[String(name).trim()] = i; });
  const rows = values.slice(1)
    .filter(function (r) { return r[h['시험']] !== '' && r[h['구글ID']] !== ''; })
    .map(function (r) {
      return {
        nickname: r[h['닉네임']],
        googleId: String(r[h['구글ID']]),
        exam:     r[h['시험']],
        score:    r[h['점수']],
        total:    r[h['총문제']],
        rate:     r[h['정답률']]
      };
    });
  return json_(rows);
}

/* ───────── 메인 화면 댓글 ─────────
 * '댓글' 시트(없으면 자동 생성): 시간 | 닉네임 | 이메일 | 내용 | 숨김
 * 부적절한 댓글은 시트에서 '숨김' 열에 아무 값(예: x)을 넣으면 화면에서 사라진다.
 */
function commentSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('댓글');
  if (!sh) {
    sh = ss.insertSheet('댓글');
    sh.appendRow(['시간', '닉네임', '이메일', '내용', '숨김']);
  }
  return sh;
}

function addComment_(data) {
  const text = String(data.text || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  const nick = String(data.nickname || '').trim().slice(0, 12);
  const mail = String(data.email || '').trim().toLowerCase().slice(0, 100);
  if (!text || !nick || !mail) return json_({ status: 'error', message: 'invalid' });

  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const sh = commentSheet_();
    const last = sh.getLastRow();
    // 같은 이메일이 20초 안에 또 쓰면 거절 (최근 30행만 확인)
    if (last > 1) {
      const from = Math.max(2, last - 29);
      const rows = sh.getRange(from, 1, last - from + 1, 3).getValues();
      for (let i = rows.length - 1; i >= 0; i--) {
        if (String(rows[i][2]).toLowerCase() === mail && Date.now() - new Date(rows[i][0]).getTime() < 20000)
          return json_({ status: 'error', message: 'too fast' });
      }
    }
    // 수식으로 해석되지 않도록 앞에 ' 를 붙여 저장
    sh.appendRow([new Date(), nick, mail, "'" + text, '']);
    return json_({ status: 'ok' });
  } finally {
    lock.releaseLock();
  }
}

// 최신 50개를 최신순으로. 이메일·숨김 처리된 행은 내보내지 않는다.
function listComments_() {
  const values = commentSheet_().getDataRange().getValues();
  const out = [];
  for (let i = values.length - 1; i >= 1 && out.length < 50; i--) {
    const r = values[i];
    if (String(r[4]).trim() !== '') continue;
    const t = r[0];
    out.push({
      time: t instanceof Date ? t.toISOString() : String(t),
      nickname: String(r[1]),
      text: String(r[3]).replace(/^'/, '')
    });
  }
  return json_({ comments: out });
}
