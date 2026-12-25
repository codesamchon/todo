<div align="center">

# 📋 아이젠하워 4분면 & 상태 보드 To-Do
**Google Workspace (Sheets · Calendar · Gmail) & Gemini AI 기반 개인용 할 일 관리 웹앱**

<p>
  <img src="https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white" alt="HTML5" />
  <img src="https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white" alt="CSS3" />
  <img src="https://img.shields.io/badge/Vanilla_JS-F7DF1E?style=flat-square&logo=javascript&logoColor=2C2923" alt="JavaScript" />
  <img src="https://img.shields.io/badge/Google_Apps_Script-4285F4?style=flat-square&logo=google&logoColor=white" alt="Google Apps Script" />
  <img src="https://img.shields.io/badge/Google_Sheets_DB-34A853?style=flat-square&logo=googlesheets&logoColor=white" alt="Google Sheets" />
  <img src="https://img.shields.io/badge/Google_Calendar-EA4335?style=flat-square&logo=googlecalendar&logoColor=white" alt="Google Calendar" />
  <img src="https://img.shields.io/badge/Gemini_API-8E75B2?style=flat-square&logo=googlegemini&logoColor=white" alt="Gemini API" />
  <img src="https://img.shields.io/badge/GitHub_Pages-222222?style=flat-square&logo=githubpages&logoColor=white" alt="GitHub Pages" />
</p>

<p>
  별도의 유료 서버나 외부 프레임워크 없이 <b>GitHub Pages</b>와 본인의 <b>구글 계정</b>만으로<br/>
  PC와 스마트폰 어디서나 실시간 동기화하여 사용하는 올인원 생산성 보드입니다.
</p>

</div>

---

## 🖼️ 화면 미리보기 (Screenshots)

> 💡 **이미지 넣는 법**: 저장소에 `screenshots` 폴더를 만들고 캡처 이미지를 올린 뒤 아래 경로를 맞춰주거나, GitHub 이슈/댓글 창에 이미지를 드래그해 생성된 `https://github.com/user-attachments/assets/...` 주소를 `src="..."`에 붙여넣으세요.

### 1. PC 메인 화면 (4분면 매트릭스 + 데일리 브리핑 + 상태 보드)
<p align="center">
  <img src="./screenshots/desktop-main.png" alt="PC 메인 대시보드 화면" width="100%" />
</p>

### 2. 모바일 반응형 뷰 & 구글 캘린더 4분면 컬러 연동
| 📱 모바일 웹앱 (터치 드래그 & 브리핑) | ✉️ Gmail 기반 AI 할 일 추천 | 📅 구글 보조 캘린더 양방향 연동 |
| :---: | :---: | :---: |
| <img src="./screenshots/mobile-view.png" alt="모바일 화면" width="240" /> | <img src="./screenshots/mail-recommend.png" alt="메일 작업 추천" width="280" /> | <img src="./screenshots/calendar-sync.png" alt="캘린더 컬러 연동" width="280" /> |
| 홈 화면 앱(PWA) 및 `⠿` 터치 이동 | 안 읽은 중요 메일 자동 추출 → 4분면 추가 | Q1~Q4 색상 구분 및 드래그 날짜 역동기화 |

---

## ✨ 주요 기능

* **아이젠하워 4분면 & 상태 보드 동시 관리**: 드래그 앤 드롭(PC 마우스 / 모바일 `⠿` 터치 핸들) 및 원탭 드롭다운으로 우선순위(Q1~Q4)와 진행 상태(`To Do` / `Doing` / `Done` / `On Hold`)를 즉시 변경하고 마감일(D-Day) 임박 순으로 자동 정렬합니다.
* **구글 시트 DB 동기화**: 모든 할 일은 내 구글 스프레드시트(`Tasks` 탭)에 안전하게 저장되며, 앱에서 삭제하더라도 시트에는 `deleted` 태그로 기록이 남습니다(소프트 삭제).
* **구글 보조 캘린더 양방향 연동**: 마감일이 있는 할 일은 전용 보조 캘린더에 4분면별 색상(Q1 빨강, Q2 파랑, Q3 노랑, Q4 세이지, 완료/보류 회색)으로 자동 등록됩니다. 구글 캘린더 앱에서 일정을 다른 날짜로 옮기거나 지우면 웹앱에도 역방향으로 자동 반영됩니다.
* **☀️ 정오 데일리 브리핑 & ✉️ Gmail 할 일 추천**: 매일 낮 12시(또는 수동 실행 시) 주요 환율·증시 지수, 미국·한국 경제 뉴스 3줄 요약과 함께 최근 안 읽은 주요 Gmail에서 처리해야 할 작업을 AI가 최대 5개까지 추천해 줍니다(원본 메일의 '안 읽음' 상태는 그대로 유지).
* **모바일 앱(PWA) 설치 지원**: 스마트폰 홈 화면에 추가해 일반 앱처럼 전체 화면으로 사용할 수 있습니다.
* **개인정보 및 키 보안**: 공개된 GitHub 코드 안에는 개인 URL이나 비밀번호, API 키가 포함되지 않으며, 내 구글 계정 내부(`Script Properties`)와 내 기기 브라우저(`localStorage`)에만 분리 보관됩니다.

---

## 📁 저장소 파일 구성

GitHub 저장소 최상위(루트) 경로에 프론트엔드 파일들을 배치하고, `Code.gs`는 내 구글 Apps Script 프로젝트에 붙여넣어 사용합니다.

```text
├── index.html      # 메인 화면 구조 (PWA 메타 태그 포함)
├── styles.css      # 웜 베이지 테마 반응형 스타일 및 모바일 터치 UI
├── app.js          # 4분면·상태 보드 로직, 드래그 앤 드롭, 인라인 날짜 변경
├── sync.js         # Google Apps Script 양방향 동기화 및 브리핑 렌더링
├── manifest.json   # 모바일 홈 화면 앱(PWA) 설치 설정 (선택)
├── icon.svg        # 앱 아이콘 (선택)
├── Code.gs         # [구글 Apps Script 붙여넣기용] 백엔드 통합 코드
└── screenshots/    # README 미리보기용 스크린샷 폴더 (선택)
```

---

## 🚀 초보자용 Step-by-Step 설치 매뉴얼

처음 설정할 때 아래 **1단계부터 5단계까지 순서대로 1회만 진행**하면 모든 연동이 완료됩니다. (예상 소요 시간: 약 10~15분)

### Step 1. 구글 시트·보조 캘린더·Gemini API 키 준비하기 (3가지 재료)

내 구글 계정에서 데이터를 담을 시트와 달력, AI 요약용 키를 각각 준비해 메모장에 복사해 둡니다.

#### 1-1. 구글 스프레드시트 ID (`SHEET_ID`) 복사
1. [Google 스프레드시트](https://sheets.new)에 접속해 새 빈 시트를 하나 만듭니다. (이름 예시: `To-Do DB`)
2. 브라우저 상단 주소창의 URL에서 `/d/`와 `/edit` 사이에 있는 긴 영문·숫자 문자열만 복사해 둡니다.
   * 예시: `https://docs.google.com/spreadsheets/d/`**`1aBcDeFgHiJkLmNoPqRsTuVwXyZ1234567890`**`/edit`
   * *(시트 안에 탭이나 표를 직접 만들 필요는 없습니다. 첫 동기화 시 자동으로 `Tasks`, `Briefing` 탭이 생성됩니다.)*

#### 1-2. To-Do 전용 보조 캘린더 ID (`CALENDAR_ID`) 복사
기존 개인 약속과 섞이지 않도록 **보조 캘린더를 새로 만들어** 연결합니다. (기본 캘린더는 안전을 위해 코드에서 차단되어 있습니다.)
1. PC에서 [Google 캘린더](https://calendar.google.com)에 접속합니다.
2. 왼쪽 메뉴의 **다른 캘린더** 옆 **`+` 버튼 → [새 캘린더 만들기]**를 클릭합니다.
3. 이름(예: `To-Do 마감일`)을 입력하고 **[캘린더 만들기]**를 누릅니다.
4. 왼쪽 목록에 새로 생긴 달력 이름 옆 **점 3개(`⋮`) → [설정 및 공유]**를 클릭합니다.
5. 화면을 아래로 내려 **캘린더 통합** 항목에 있는 **`... @group.calendar.google.com`** 형태의 **캘린더 ID** 전체를 복사해 둡니다.

#### 1-3. Gemini API 키 (`GEMINI_API_KEY`) 발급
1. [Google AI Studio](https://aistudio.google.com/app/apikey)에 구글 계정으로 로그인합니다.
2. **[Create API key]** 버튼을 눌러 새 API 키를 발급받고 복사해 둡니다.

---

### Step 2. Google Apps Script (백엔드) 설정 및 웹 앱 배포

1. [Google Apps Script](https://script.google.com)에 접속해 좌측 상단 **[+ 새 프로젝트]**를 클릭합니다.
2. 프로젝트 이름을 클릭해 알아보기 쉽게 변경합니다(예: `To-Do Sync Bridge`).
3. 기본으로 적혀 있는 `function myFunction() {}` 코드를 모두 지우고, 이 저장소에 있는 **`Code.gs`** 파일의 전체 내용을 복사해 붙여넣은 뒤 **저장 아이콘(💾 또는 `Ctrl + S`)**을 누릅니다.
4. 왼쪽 사이드바 메뉴에서 **⚙️ 프로젝트 설정 (Project Settings)**을 클릭합니다.
5. 맨 아래 **스크립트 속성 (Script Properties)** 영역에서 **[스크립트 속성 추가]**를 눌러 아래 **4개 항목**을 정확히 입력하고 **[스크립트 속성 저장]**을 누릅니다. *(속성 이름의 영문 대문자와 밑줄 `_`에 주의하세요.)*

| 속성 (Property) | 값 (Value) |
| :--- | :--- |
| `SECRET_TOKEN` | 본인이 직접 정하는 비밀번호 (영문·숫자 조합 20자 이상 권장, 나중에 웹앱에 입력할 값) |
| `SHEET_ID` | Step 1-1에서 복사한 구글 스프레드시트 ID |
| `CALENDAR_ID` | Step 1-2에서 복사한 보조 캘린더 ID (`...@group.calendar.google.com`) |
| `GEMINI_API_KEY` | Step 1-3에서 발급받은 Gemini API 키 |

6. 우측 상단의 파란색 **[배포] → [새 배포]** 버튼을 클릭합니다.
7. 왼쪽 **유형 선택(⚙️ 톱니바퀴)**을 눌러 **[웹 앱]**을 선택하고 아래와 같이 설정합니다.
   * **설명**: `v1` (자유 입력)
   * **다음 사용자 인증 정보로 실행**: **`나 (본인 이메일)`**
   * **액세스 권한이 있는 사용자**: **`모든 사용자 (Anyone)`** *(외부 GitHub Pages 화면에서 CORS 제한 없이 통신하기 위해 필요하며, 실제 요청은 `SECRET_TOKEN` 비밀번호로 검증합니다.)*
8. **[배포]**를 누른 뒤 권한 승인 창이 뜨면 아래 순서대로 승인합니다.
   * **[액세스 승인]** 클릭 → 본인 구글 계정 선택 → 좌측 하단 **[고급(Advanced)]** 클릭 → **[... (안전하지 않음)으로 이동]** 클릭 → **[허용]** 클릭
   * *(본인이 직접 작성한 스크립트라 구글의 마켓플레이스 심사를 거치지 않았다는 안내이므로 그대로 진행하면 됩니다.)*
9. 배포 완료 창에 나오는 **`https://script.google.com/macros/s/.../exec`** 형태의 **웹 앱 URL**을 복사해 메모장에 저장해 둡니다.

---

### Step 3. 매일 낮 12시 자동 브리핑 트리거 켜기 (선택)

매일 정오마다 환율·뉴스 요약과 Gmail 할 일 추천을 자동으로 갱신하고 싶다면 아래 작업을 1회 실행해 주세요.

1. Apps Script 왼쪽 메뉴에서 다시 **`< >` 편집기** 화면으로 돌아옵니다.
2. 상단 툴바의 함수 선택 드롭다운(기본값 `jsonOut` 등으로 표시된 곳)을 클릭해 **`setupNoonBriefingTrigger`**를 선택합니다.
3. 바로 왼쪽의 **[▷ 실행]** 버튼을 한 번 클릭합니다. (추가 권한 승인 창이 뜨면 동일하게 허용해 줍니다.)
4. 하단 실행 로그에 `실행 완료`가 표시되면 매일 낮 12시(한국 시간 기준)마다 자동 요약이 실행됩니다.

---

### Step 4. 나만의 GitHub Pages 웹앱으로 띄우기

1. 이 GitHub 저장소 우측 상단의 **[Fork]** 버튼을 눌러 내 계정으로 복사하거나, 파일들을 다운로드해 내 새 **Public(공개)** 저장소 최상위(루트) 경로에 업로드합니다.
   * *(무료 GitHub 계정에서 GitHub Pages를 사용하려면 일반적으로 저장소가 Public이어야 합니다.)*
2. 내 저장소 상단 메뉴 맨 오른쪽의 **[⚙️ Settings]** 탭을 클릭합니다.
3. 왼쪽 사이드바 메뉴에서 **[Pages]**를 클릭합니다.
4. **Build and deployment** 항목에서 아래와 같이 설정합니다.
   * **Source**: `Deploy from a branch`
   * **Branch**: `main` (또는 `master`) 선택 / 폴더는 `/ (root)` 그대로 유지 → **[Save]** 클릭
5. 약 1~2분 뒤 페이지를 새로고침(F5)하면 상단에 내 전용 웹앱 주소가 나타납니다.
   * `https://본인깃허브아이디.github.io/저장소이름/`

---

### Step 5. PC & 스마트폰에서 연동 켜기 및 앱 설치

1. 배포된 내 GitHub Pages 주소로 접속합니다.
2. 우측 상단 **[☁️ 시트·캘린더 연동]** 버튼을 클릭합니다.
3. 입력창에 아래 두 가지를 넣고 **[저장 및 동기화]**를 누릅니다.
   * **웹 앱 URL**: Step 2-9에서 복사한 `https://script.google.com/macros/s/.../exec` 주소
   * **보안 토큰**: Step 2-5에서 직접 정했던 `SECRET_TOKEN` 비밀번호
4. 우측 상단 상태 배지가 **`시트·캘린더 동기화됨`**(초록색)으로 바뀌면 연동이 완료된 것입니다.
5. **스마트폰 홈 화면에 앱으로 설치하기**:
   * **Android (Chrome)**: 웹앱 주소 접속 → 우측 상단 메뉴(`⋮`) → **[앱 설치]** 또는 **[홈 화면에 추가]** → 앱 실행 후 `☁️ 시트·캘린더 연동` 1회 입력
   * **iOS (Safari)**: Safari로 웹앱 주소 접속 → 하단 **[공유]** 버튼 → **[홈 화면에 추가]** → 홈 화면에 생긴 아이콘으로 실행 후 `☁️ 시트·캘린더 연동` 1회 입력 *(iOS는 Safari 브라우저와 홈 화면 웹앱의 저장 공간이 분리되어 있으므로 설치 후 앱 안에서 1회 입력해 주세요.)*

---

## 💡 일상 사용 팁

* **빠른 기한 설정 및 변경**: 할 일 카드의 `+ 기한 설정` 또는 `D-Day` 배지를 바로 클릭하면 수정 창을 열지 않고도 즉시 날짜를 바꾸거나 `×` 버튼으로 기한을 해제할 수 있습니다.
* **구글 캘린더에서 일정 미루기**: 구글 캘린더 앱에서 To-Do 일정을 다른 날짜로 드래그해 옮긴 뒤, 웹앱을 열거나 `🔄 동기화`를 누르면 변경된 마감일이 웹앱에도 반영됩니다.
* **메일 추천 작업 추가하기**: `☀️ 정오 데일리 브리핑` 우측의 `↻ 지금 요약`을 누르면 최근 3일 안 읽은 메일을 분석해 4분면 바로 아래에 추천 카드를 띄워줍니다. 원하는 사분면(Q1~Q4)으로 드래그하거나 `+ 4분면 추가` 드롭다운에서 선택하면 정식 할 일로 등록됩니다.

---

## 🛠️ 문제 해결 (자주 묻는 질문)

* **Q. 배지에 `오류: Unauthorized`가 표시됩니다.**
  * 웹앱에 입력한 보안 토큰과 Apps Script `스크립트 속성`에 저장한 `SECRET_TOKEN` 값이 일치하지 않을 때 주로 발생합니다. 앞뒤 공백이 들어가지 않았는지 확인해 주세요.
* **Q. `SECRET_TOKEN and secondary CALENDAR_ID required` 오류가 뜹니다.**
  * `CALENDAR_ID`에 본인 기본 지메일 주소나 `primary`를 넣었을 때 차단되는 안전장치입니다. Step 1-2를 참고해 새로 만든 보조 캘린더 ID(`...@group.calendar.google.com`)를 넣어주세요.
* **Q. 나중에 `Code.gs` 코드를 수정했는데 웹앱에 반영되지 않습니다.**
  * Apps Script 코드를 수정한 뒤에는 `[새 배포]`가 아니라 **`[배포] → [배포 관리] → 연필 아이콘(수정) → 버전: [새 버전] 선택 → [배포]`**로 업데이트해야 기존 `.../exec` 주소를 그대로 유지하면서 새 코드가 반영됩니다.
* **Q. `styles.css`나 `app.js`를 수정해 GitHub에 올렸는데 스마트폰에서 옛날 화면이 보입니다.**
  * 모바일 브라우저 캐시 때문일 가능성이 높습니다. `index.html` 상단 `<head>` 안에 있는 `?v=10`(또는 `?v=11`) 숫자를 1씩 올려 저장하면 새 파일로 갱신됩니다.
