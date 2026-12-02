# quiz-web — 작업 가이드

경희대 파이썬/응용데이터분석 기출 퀴즈 웹앱. Vercel 정적 배포(`main` 푸시 시 자동 배포). 운영 주소: https://quiz-web-murex.vercel.app/ (관리자: `/admin.html`). 제품 배경과 요구사항은 [PRD.md](PRD.md).

## 구조
- `index.html` — 앱 전부(HTML/CSS/JS 인라인). 시험 목록은 `EXAMS`(Python), `EXAMS_ADA`(응용데이터분석) 배열.
- `data/*.json` — 시험별 문제. 파일명 = 시험 id.
- `admin.html` — 관리자 통계 페이지(문항별 오답률). 설계는 [PRD_admin.md](PRD_admin.md). Google 로그인 토큰을 Apps Script로 보내 허용 목록 이메일만 집계용 행을 받는다. 순수 로직은 `/*LOGIC-START*/~/*LOGIC-END*/` 구간.
- `apps-script/admin.gs` — Apps Script 코드의 참고용 사본(실제 코드는 Google 쪽). 수정하면 Apps Script에도 반영·재배포 필요.
- `vendor/` — highlight.js(11.9.0)와 `vs2015` 테마. 코드 블록 문법 강조용(퀴즈·리뷰·관리자 화면). 외부 CDN 없이 자체 호스팅.
- `script.js` — 초기 버전의 잔재. `index.html`에서 로드하지 않음. 수정 불필요.
- 빌드/테스트 없음. 로컬 확인은 정적 서버로 `index.html`을 열면 됨(`fetch`가 필요해서 `file://`은 불가).

## 시험 id 규칙
`{연도}_{학기}_{m|f}` — m=중간, f=기말. 예: `2023_1_m`, `2024_2_f`. 응용데이터분석은 `ada_` 접두사(`ada_2024_1_m`).
분반이 있는 시험은 `_00`, `_01`을 뒤에 붙인다(예: `2026_2_m_00` = 2026-2 중간고사 00분반).
새 시험 추가 = `data/<id>.json` 생성 + `index.html`의 `EXAMS`/`EXAMS_ADA`에 항목 추가.

## 문제 JSON 스키마
배열 안의 객체:
```
id            "<시험id>_<번호>"  (파일명과 반드시 일치시킬 것)
type          "mcq" | "saq"(주관식, options 없음)
language      "python"
tags          []
question      "문제 문장\n\n코드"   ← 코드는 문장 뒤 빈 줄(\n\n) 다음에 붙임. 렌더러가 첫 단락=문장, 나머지=코드로 분리
options       [{ "text": "...", "isCorrect": true|false }]   ← 정답 1개=단일선택, 2개 이상=복수선택(모두 골라야 정답), 없음(주관식)
answers       객관식: 정답 텍스트 또는 null / 주관식: 정답 문자열(채점에 쓰임). 선택적으로 `acceptedAnswers: ["..."]`로 추가 허용 답안 지정
explanation_kor / explanation_eng   한/영 해설
image         (선택) 이미지 경로 `data/img/<문제id>.png` (용량 때문에 base64 임베드 대신 파일 경로 사용)
```
로딩 시 `question`이 null이거나, 객관식인데 `isCorrect`가 하나도 없거나, 주관식인데 `answers`가 비어 있는 문제는 **조용히 제외**된다. 문제가 안 보이면 이 조건부터 확인.

주관식 채점: 공백 제거, 따옴표 종류 통일, 바깥 따옴표·끝 세미콜론 무시 후 `answers`와 정확히 비교(대소문자 구분). 표기가 여러 가지인 코드형 답은 오채점될 수 있으니 `acceptedAnswers`를 추가한다.
시트 `틀린문항` 형식: 객관식 `3→5`, 복수선택 `8→1+3`, 주관식 `9→"입력한 답"`.

## 데이터 수정 시 체크리스트
1. 코드가 있는 문제는 실제로 실행(또는 손으로 추적)해 정답/해설을 검증한다.
2. 정답 보기가 정확히 1개인지 확인(복수 정답 방지: 따옴표·공백 같은 사소한 차이 주의).
3. 해설의 값이 코드와 일치하는지 확인(예: 문자열 길이).
4. 다른 시험 파일을 통째로 복사해 덮어쓰지 말 것. id 접두사와 문제 내용이 해당 시험 것인지 확인.
5. 수정 후 `node -e "JSON.parse(require('fs').readFileSync('data/<id>.json','utf8'))"`로 파싱 확인.
6. 원본 소스는 `퀴즈 원본/`(git 제외, 로컬 전용)의 시험별 폴더(예: `2024-2_Mid/`)에 `.json`(문제문장·보기·해설)과 `.py`(코드)로 분리돼 있다. 웹이 읽는 것은 `data/*.json`뿐이며, 원본은 의심스러울 때 대조용. 수정은 `data/`에서만 한다.

## 외부 연동
- Google 로그인(GSI)으로 사용자 식별, 닉네임은 `localStorage`(`quizUser` 등)와 시트에 저장.
- 점수/랭킹은 Google Apps Script 웹앱(`SHEET_URL`, `index.html` 상단 CONFIG)에 GET(조회)/POST(저장). 랭킹은 계정별 최고 점수만, 과목(python/ada)별 탭.

## 작업 규칙
- 커밋/푸시는 사용자가 요청할 때만. 푸시하면 곧바로 운영에 반영된다.
- 커밋 메시지는 영어 한 줄 요약(기존 관례), 말미에 Co-Authored-By 라인.
