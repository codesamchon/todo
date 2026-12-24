/**
 * Code.gs - 아이젠하워 매트릭스 & 상태 보드 To-Do + 정오 브리핑 & Gmail 작업 추천 통합 백엔드 (v8.2)
 * 기능:
 *   1. 구글 시트 DB 동기화 ('Tasks' 탭, 삭제 시 행 유지 및 tag='deleted' 소프트 삭제)
 *   2. 보조 구글 캘린더 양방향 자동 연동
 *      - 웹앱 -> 캘린더: 4분면·상태별 컬러 코딩 (Q1 RED, Q2 BLUE, Q3 YELLOW, Q4 SAGE, done/on hold GRAY)
 *      - 캘린더 -> 시트·웹앱 역동기화: 달력에서 일정 날짜 드래그 이동 시 마감일 갱신, 달력에서 일정 삭제 시 tag='deleted' 소프트 삭제
 *      - 충돌 방지 병합: 웹앱 미새로고침 상태에서 다른 카드를 수정해도 dirtyDeadlineIds 외 카드의 캘린더 변경분 보존
 *   3. 매일 낮 12시 환율·지수·뉴스 3줄 요약 + 최근 3일 안 읽은 Gmail 기반 작업·검토 추천 최대 5건 ('Briefing' 탭)
 *      - 원본 Gmail 읽음 상태 변경 없음 (markRead 미호출)
 *
 * [필수 Script Properties 설정 (프로젝트 설정 ⚙️ -> 스크립트 속성)]
 * - SECRET_TOKEN   : 웹앱 연동창에 입력할 보안 비밀번호 (20자 이상 권장)
 * - CALENDAR_ID    : To-Do 전용 보조 캘린더 ID (... @group.calendar.google.com)
 * - SHEET_ID       : DB로 사용할 구글 스프레드시트 ID (시트 URL의 /d/와 /edit 사이 문자열)
 * - GEMINI_API_KEY : Google AI Studio Gemini API 키 (정오 데일리 브리핑 & 메일 작업 추천용)
 */

const MAX_PAYLOAD_LEN = 150000;
const MAX_TITLE_LEN = 120;
const MAX_TASKS_COUNT = 500;
const MAX_BATCH_DELETE = 50;
const ALLOWED_STATUS = ['to do', 'doing', 'done', 'on hold'];
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const SHEET_TAB_NAME = 'Tasks';
const SHEET_HEADERS = [
  'id',
  'title',
  'urgent',
  'important',
  'status',
  'deadline',
  'createdAt',
  'calendarEventId',
  'tag'
];

function jsonOut(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function parseStrictDate(ymd) {
  if (typeof ymd !== 'string' || !DATE_RE.test(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) ? dt : null;
}

function getTasksSheet(sheetId) {
  const ss = SpreadsheetApp.openById(sheetId);
  let sheet = ss.getSheetByName(SHEET_TAB_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_TAB_NAME);
    sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setValues([SHEET_HEADERS]);
    sheet.setFrozenRows(1);
    return sheet;
  }
  if (sheet.getMaxColumns() < SHEET_HEADERS.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), SHEET_HEADERS.length - sheet.getMaxColumns());
  }
  if (sheet.getLastRow() === 0 || String(sheet.getRange(1, SHEET_HEADERS.length).getValue()).trim() !== 'tag') {
    sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setValues([SHEET_HEADERS]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function formatCellDate(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  const s = String(val).trim();
  return parseStrictDate(s) ? s : '';
}

function readSheetTasks(sheet, includeDeleted) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, SHEET_HEADERS.length).getValues();
  const list = [];
  for (let i = 0; i < values.length; i++) {
    const [id, title, urgent, important, status, deadline, createdAt, calendarEventId, tag] = values[i];
    const cleanTitle = String(title || '').trim().slice(0, MAX_TITLE_LEN);
    const cleanId = String(id || '').trim().slice(0, 64);
    if (!cleanId || !cleanTitle) continue;
    const rawTag = String(tag || '').trim();
    const cleanTag = rawTag.toLowerCase() === 'deleted' ? 'deleted' : rawTag.slice(0, 32);
    if (!includeDeleted && cleanTag === 'deleted') continue;
    list.push({
      id: cleanId,
      title: cleanTitle,
      urgent: urgent === true || String(urgent).toLowerCase() === 'true',
      important: important === true || String(important).toLowerCase() === 'true',
      status: ALLOWED_STATUS.includes(String(status)) ? String(status) : 'to do',
      deadline: formatCellDate(deadline),
      createdAt: Number(createdAt) || Date.now(),
      calendarEventId: String(calendarEventId || '').trim(),
      tag: cleanTag
    });
  }
  return list;
}

function buildEventMeta(title, status, urgent, important) {
  const prefix = status === 'done' ? '[완료] ' : status === 'doing' ? '[진행중] ' : '';
  return {
    eventTitle: `${prefix}${title}`,
    desc: `상태: ${status}\n우선순위: ${urgent ? '급함' : '안급함'} · ${important ? '중요' : '안중요'}`
  };
}

function pickCalendarColor(status, urgent, important) {
  if (status === 'done' || status === 'on hold') return CalendarApp.EventColor.GRAY;
  if (urgent && important) return CalendarApp.EventColor.RED;      // Q1 급함·중요
  if (!urgent && important) return CalendarApp.EventColor.BLUE;    // Q2 안급함·중요
  if (urgent && !important) return CalendarApp.EventColor.YELLOW;  // Q3 급함·안중요
  return CalendarApp.EventColor.SAGE;                              // Q4 안급함·안중요
}

function writeTasksToSheet(sheet, rowsData) {
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, SHEET_HEADERS.length).clearContent();
  }
  if (rowsData.length > 0) {
    const rows = rowsData.map((t) => [
      t.id,
      t.title,
      String(t.urgent),
      String(t.important),
      t.status,
      t.deadline,
      String(t.createdAt),
      t.calendarEventId,
      t.tag || ''
    ]);
    const range = sheet.getRange(2, 1, rows.length, SHEET_HEADERS.length);
    range.setNumberFormat('@');
    range.setValues(rows);
  }
}

function readCalEventState(cal, eventId, tz) {
  if (!cal || !eventId) return { state: 'none', date: '' };
  let ev = null;
  try {
    ev = cal.getEventById(eventId);
  } catch (_) {
    return { state: 'error', date: '' };
  }
  if (!ev) return { state: 'missing', date: '' };

  try {
    if (ev.isAllDayEvent()) {
      const start = ev.getAllDayStartDate();
      const end = ev.getAllDayEndDate();
      if (!start || (end && end.getTime() <= start.getTime())) {
        return { state: 'missing', date: '' };
      }
      return { state: 'ok', date: Utilities.formatDate(start, tz, 'yyyy-MM-dd') };
    }
    const st = ev.getStartTime();
    const et = ev.getEndTime();
    if (!st) return { state: 'missing', date: '' };
    if (et && et.getTime() === st.getTime() && st.getHours() === 0 && st.getMinutes() === 0) {
      return { state: 'missing', date: '' };
    }
    return { state: 'ok', date: Utilities.formatDate(st, tz, 'yyyy-MM-dd') };
  } catch (_) {
    return { state: 'missing', date: '' };
  }
}

function reconcileCalendarChanges(cal, tasks) {
  if (!cal || !Array.isArray(tasks) || tasks.length === 0) return false;
  const tz = cal.getTimeZone() || Session.getScriptTimeZone() || 'Asia/Seoul';
  let changed = false;

  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    if (!t || t.tag === 'deleted' || !t.calendarEventId) continue;
    const info = readCalEventState(cal, t.calendarEventId, tz);
    if (info.state === 'missing') {
      t.tag = 'deleted';
      t.calendarEventId = '';
      changed = true;
    } else if (info.state === 'ok' && info.date && info.date !== t.deadline) {
      t.deadline = info.date;
      changed = true;
    }
  }
  return changed;
}

function removeCalEvent(cal, evId) {
  if (!evId) return '';
  try {
    const ev = cal.getEventById(evId);
    if (ev) ev.deleteEvent();
  } catch (_) {}
  return '';
}

function syncTaskCalendarEvent(cal, task, prev) {
  const eventId = (prev && prev.calendarEventId) || task.calendarEventId || '';
  if (!task.deadline) {
    return removeCalEvent(cal, eventId);
  }

  const changed = !prev || !eventId ||
    prev.title !== task.title ||
    prev.deadline !== task.deadline ||
    prev.status !== task.status ||
    prev.urgent !== task.urgent ||
    prev.important !== task.important;

  if (!changed) return eventId;

  const dateObj = parseStrictDate(task.deadline);
  if (!dateObj) return eventId;

  const { eventTitle, desc } = buildEventMeta(task.title, task.status, task.urgent, task.important);
  const color = pickCalendarColor(task.status, task.urgent, task.important);
  let ev = eventId ? cal.getEventById(eventId) : null;
  if (ev) {
    try {
      ev.setTitle(eventTitle);
      ev.setDescription(desc);
      ev.setAllDayDate(dateObj);
      ev.setColor(color);
      return ev.getId();
    } catch (_) {}
  }
  ev = cal.createAllDayEvent(eventTitle, dateObj, { description: desc });
  try { ev.setColor(color); } catch (_) {}
  return ev.getId();
}

function saveSheetTasks(sheet, cal, rawTasks, dirtyDeadlineIds) {
  const prevList = readSheetTasks(sheet, true);
  reconcileCalendarChanges(cal, prevList);

  const prevMap = {};
  prevList.forEach((p) => { prevMap[p.id] = p; });

  const hasDirtyTracking = Array.isArray(dirtyDeadlineIds);
  const dirtySet = {};
  if (hasDirtyTracking) {
    dirtyDeadlineIds.forEach((id) => {
      if (typeof id === 'string') dirtySet[id.trim()] = true;
    });
  }

  const incomingMap = {};
  const incomingOrder = [];

  for (let i = 0; i < rawTasks.length; i++) {
    const r = rawTasks[i];
    if (!r || typeof r !== 'object') continue;
    const cleanTitle = String(r.title || '').trim().slice(0, MAX_TITLE_LEN);
    const id = String(r.id || '').trim().slice(0, 64);
    if (!id || !cleanTitle || incomingMap[id]) continue;

    const rawDeadline = String(r.deadline || '').trim();
    const rawTag = typeof r.tag === 'string' ? r.tag.trim() : '';
    incomingMap[id] = {
      id,
      title: cleanTitle,
      urgent: Boolean(r.urgent),
      important: Boolean(r.important),
      status: ALLOWED_STATUS.includes(r.status) ? r.status : 'to do',
      deadline: parseStrictDate(rawDeadline) ? rawDeadline : '',
      createdAt: Number(r.createdAt) || Date.now(),
      calendarEventId: typeof r.calendarEventId === 'string' ? r.calendarEventId.trim().slice(0, 256) : '',
      tag: rawTag.toLowerCase() === 'deleted' ? 'deleted' : rawTag.slice(0, 32)
    };
    incomingOrder.push(id);
  }

  const merged = [];
  prevList.forEach((prev) => {
    const inc = incomingMap[prev.id];
    if (!inc) {
      merged.push({
        ...prev,
        calendarEventId: removeCalEvent(cal, prev.calendarEventId),
        tag: 'deleted'
      });
    } else if (inc.tag === 'deleted' || prev.tag === 'deleted') {
      merged.push({
        ...inc,
        calendarEventId: removeCalEvent(cal, prev.calendarEventId || inc.calendarEventId),
        tag: 'deleted'
      });
    } else {
      const effectiveDeadline = (hasDirtyTracking && !dirtySet[prev.id]) ? prev.deadline : inc.deadline;
      const nextTask = { ...inc, deadline: effectiveDeadline };
      merged.push({
        ...nextTask,
        calendarEventId: syncTaskCalendarEvent(cal, nextTask, prev)
      });
    }
  });

  incomingOrder.forEach((id) => {
    if (prevMap[id]) return;
    const inc = incomingMap[id];
    inc.calendarEventId = inc.tag === 'deleted'
      ? removeCalEvent(cal, inc.calendarEventId)
      : syncTaskCalendarEvent(cal, inc, null);
    merged.push(inc);
  });

  writeTasksToSheet(sheet, merged);
  return merged.filter((t) => t.tag !== 'deleted');
}

function doGet() {
  return jsonOut({ ok: true, service: 'To-Do Sheet DB & Calendar Sync Bridge v8.2' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return jsonOut({ ok: false, error: 'Sync busy, retry shortly' });
  }

  try {
    const raw = (e && e.postData && e.postData.contents) || '';
    if (!raw || raw.length > MAX_PAYLOAD_LEN) {
      return jsonOut({ ok: false, error: 'Invalid payload size' });
    }

    const props = PropertiesService.getScriptProperties();
    const expectedToken = (props.getProperty('SECRET_TOKEN') || '').trim();
    const calendarId = (props.getProperty('CALENDAR_ID') || '').trim();
    const sheetId = (props.getProperty('SHEET_ID') || '').trim();

    if (!expectedToken || !calendarId || calendarId === 'primary') {
      return jsonOut({ ok: false, error: 'SECRET_TOKEN and secondary CALENDAR_ID required' });
    }

    const body = JSON.parse(raw);
    if (!timingSafeEqual(String(body.token || ''), expectedToken)) {
      return jsonOut({ ok: false, error: 'Unauthorized' });
    }

    // 1. 구글 시트 DB + 보조 캘린더 변경분 역동기화 + 최신 정오 브리핑 동시 로드
    if (body.action === 'loadTasks') {
      if (!sheetId) return jsonOut({ ok: false, error: 'SHEET_ID property not configured' });
      const sheet = getTasksSheet(sheetId);
      const cal = CalendarApp.getCalendarById(calendarId);
      const allRows = readSheetTasks(sheet, true);
      if (cal && reconcileCalendarChanges(cal, allRows)) {
        writeTasksToSheet(sheet, allRows);
      }
      const activeTasks = allRows.filter((t) => t.tag !== 'deleted');
      const briefing = readLatestBriefing(sheetId);
      return jsonOut({ ok: true, tasks: activeTasks, hasRows: allRows.length > 0, briefing });
    }

    // 1-2. 수동 즉시 브리핑 + 메일 작업 추천 생성
    if (body.action === 'refreshBriefing') {
      if (!sheetId) return jsonOut({ ok: false, error: 'SHEET_ID property not configured' });
      const briefing = generateDailyBriefing();
      return jsonOut({ ok: true, briefing });
    }

    // 1-3. 메일 추천 항목 개별 삭제 동기화 (Tasks 시트 기록 없음)
    if (body.action === 'dismissMailTasks') {
      if (!sheetId) return jsonOut({ ok: false, error: 'SHEET_ID property not configured' });
      const briefing = dismissBriefingMailTasks(sheetId, body.dismissMailIds);
      return jsonOut({ ok: true, briefing });
    }

    // 2. 구글 시트 DB 저장 + 보조 캘린더 양방향 병합 동기화 (+ 승격된 메일 추천 제거 반영)
    if (body.action === 'saveTasks') {
      if (!sheetId) return jsonOut({ ok: false, error: 'SHEET_ID property not configured' });
      if (!Array.isArray(body.tasks) || body.tasks.length > MAX_TASKS_COUNT) {
        return jsonOut({ ok: false, error: 'Invalid tasks array' });
      }
      const cal = CalendarApp.getCalendarById(calendarId);
      if (!cal) return jsonOut({ ok: false, error: 'Target secondary calendar not found' });
      const sheet = getTasksSheet(sheetId);
      const saved = saveSheetTasks(sheet, cal, body.tasks, body.dirtyDeadlineIds);
      if (Array.isArray(body.dismissMailIds) && body.dismissMailIds.length > 0) {
        try { dismissBriefingMailTasks(sheetId, body.dismissMailIds); } catch (_) {}
      }
      return jsonOut({ ok: true, tasks: saved });
    }

    // 3. 하위 호환용 단건 캘린더 동기화
    if (body.action === 'upsert') {
      const cal = CalendarApp.getCalendarById(calendarId);
      if (!cal) return jsonOut({ ok: false, error: 'Target secondary calendar not found' });

      const eventId = typeof body.calendarEventId === 'string' && body.calendarEventId.length <= 256
        ? body.calendarEventId
        : null;
      let event = eventId ? cal.getEventById(eventId) : null;

      if (!body.deadline) {
        if (event) {
          try { event.deleteEvent(); } catch (_) {}
        }
        return jsonOut({ ok: true, calendarEventId: null });
      }

      const dateObj = parseStrictDate(body.deadline);
      if (!dateObj) return jsonOut({ ok: false, error: 'Invalid deadline format' });

      const cleanTitle = String(body.title || '').trim().slice(0, MAX_TITLE_LEN);
      if (!cleanTitle) return jsonOut({ ok: false, error: 'Empty title' });

      const status = ALLOWED_STATUS.includes(body.status) ? body.status : 'to do';
      const { eventTitle, desc } = buildEventMeta(cleanTitle, status, Boolean(body.urgent), Boolean(body.important));
      const color = pickCalendarColor(status, Boolean(body.urgent), Boolean(body.important));

      if (event) {
        try {
          event.setTitle(eventTitle);
          event.setDescription(desc);
          event.setAllDayDate(dateObj);
        } catch (_) {
          event = cal.createAllDayEvent(eventTitle, dateObj, { description: desc });
        }
      } else {
        event = cal.createAllDayEvent(eventTitle, dateObj, { description: desc });
      }
      try { event.setColor(color); } catch (_) {}
      return jsonOut({ ok: true, calendarEventId: event.getId() });
    }

    // 4. 하위 호환용 일괄 캘린더 삭제
    if (body.action === 'batchDelete') {
      if (!Array.isArray(body.calendarEventIds) || body.calendarEventIds.length > MAX_BATCH_DELETE) {
        return jsonOut({ ok: false, error: 'Invalid batchDelete list' });
      }
      const cal = CalendarApp.getCalendarById(calendarId);
      if (!cal) return jsonOut({ ok: false, error: 'Target secondary calendar not found' });

      body.calendarEventIds.forEach((id) => {
        if (typeof id !== 'string' || !id || id.length > 256) return;
        try {
          const ev = cal.getEventById(id);
          if (ev) ev.deleteEvent();
        } catch (_) {}
      });
      return jsonOut({ ok: true });
    }

    return jsonOut({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : 'Request failed') });
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// 정오 환율·지수·뉴스·안 읽은 Gmail 수집 + Gemini 요약/작업 추천 + 12시 트리거 모듈
// ============================================================================
const BRIEFING_TAB_NAME = 'Briefing';
const GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'];

function getBriefingSheet(sheetId) {
  const ss = SpreadsheetApp.openById(sheetId);
  let sheet = ss.getSheetByName(BRIEFING_TAB_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(BRIEFING_TAB_NAME);
    sheet.getRange(1, 1, 1, 2).setValues([['updatedAt', 'payloadJson']]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readLatestBriefing(sheetId) {
  try {
    const sheet = getBriefingSheet(sheetId);
    if (sheet.getLastRow() < 2) return null;
    const raw = sheet.getRange(2, 2).getValue();
    return raw ? JSON.parse(String(raw)) : null;
  } catch (_) {
    return null;
  }
}

function fetchMarketQuotes() {
  const targets = [
    { symbol: 'KRW=X', label: 'USD/KRW', decimals: 2, mult: 1 },
    { symbol: 'JPYKRW=X', label: 'JPY/KRW(100엔)', decimals: 2, mult: 100 },
    { symbol: '^GSPC', label: 'S&P 500', decimals: 2, mult: 1 },
    { symbol: '^IXIC', label: 'NASDAQ', decimals: 2, mult: 1 },
    { symbol: '^KS11', label: 'KOSPI', decimals: 2, mult: 1 }
  ];

  return targets.map((t) => {
    try {
      const url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(t.symbol) + '?interval=1d&range=5d';
      const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } });
      const meta = JSON.parse(res.getContentText()).chart.result[0].meta;
      const price = Number(meta.regularMarketPrice) * t.mult;
      const prev = Number(meta.chartPreviousClose || meta.previousClose) * t.mult;
      const pct = prev ? ((price - prev) / prev) * 100 : 0;
      const sign = pct > 0 ? '▲' : pct < 0 ? '▼' : '';
      return {
        label: t.label,
        priceText: price.toLocaleString('en-US', { minimumFractionDigits: t.decimals, maximumFractionDigits: t.decimals }),
        changePct: Number(pct.toFixed(2)),
        changeText: `${sign} ${Math.abs(pct).toFixed(2)}%`.trim()
      };
    } catch (_) {
      return { label: t.label, priceText: '-', changePct: 0, changeText: '-' };
    }
  });
}

function fetchRssTitles(rssUrl, limit) {
  try {
    const xml = UrlFetchApp.fetch(rssUrl, { muteHttpExceptions: true }).getContentText();
    const doc = XmlService.parse(xml);
    const items = doc.getRootElement().getChild('channel').getChildren('item');
    const out = [];
    for (let i = 0; i < items.length && out.length < limit; i++) {
      const title = (items[i].getChildText('title') || '').replace(/\s+-\s+[^-]+$/, '').trim();
      if (title) out.push(title);
    }
    return out;
  } catch (_) {
    return [];
  }
}

function fetchUnreadPrimaryEmails(limit) {
  const query = 'in:inbox is:unread -category:promotions -category:social -category:forums newer_than:3d';
  const threads = GmailApp.search(query, 0, limit);
  const items = [];
  for (let i = 0; i < threads.length && items.length < limit; i++) {
    const msgs = threads[i].getMessages();
    for (let j = msgs.length - 1; j >= 0 && items.length < limit; j--) {
      const m = msgs[j];
      if (!m.isUnread()) continue; // 읽음 상태 변경 없이 안 읽은 메시지만 수집
      const from = String(m.getFrom() || '').replace(/\s+/g, ' ').trim().slice(0, 70);
      const subject = String(m.getSubject() || '(제목 없음)').replace(/\s+/g, ' ').trim().slice(0, 110);
      const dateStr = Utilities.formatDate(m.getDate(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
      const snippet = String(m.getPlainBody() || '')
        .replace(/https?:\/\/\S+/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 380);
      items.push({ from, subject, date: dateStr, snippet });
    }
  }
  return items;
}

function summarizeWithGemini(apiKey, markets, usHeadlines, krHeadlines, unreadEmails, todayYmd) {
  const prompt = [
    '당신은 간결한 경제·시사 브리핑 에디터이자 개인 업무 비서입니다.',
    `오늘 날짜(한국 기준): ${todayYmd}`,
    '아래 시장 지표, 뉴스 헤드라인, 안 읽은 이메일을 바탕으로 한국어 JSON만 출력하세요.',
    '- usSummary: 전날 미국 증시 및 주요 경제 뉴스 핵심 요약 정확히 3문장 배열 (각 65자 이내, 수치·팩트 위주)',
    '- krSummary: 당일 국내 주요 경제·시사 뉴스 핵심 요약 정확히 3문장 배열 (각 65자 이내)',
    '- mailTasks: [안 읽은 이메일] 중 사용자가 챙겨야 할 작업·검토 항목을 최대 5개 이내 배열로 적극적으로 추출하세요.',
    '  포함 대상: 회신·제출·결제뿐 아니라 내용 검토, 일정·초대 확인, 공유 문서·리포트 확인, 청구서·명세서 점검, 주요 안내·변동사항 확인 등 놓치면 안 되는 메일.',
    '  제외 대상: 명백한 광고·마케팅 스팸, 일회용 인증번호(OTP), 단순 로그인 알림만 제외.',
    '  각 원소 형식: {"title":"할 일·확인 제목(45자 이내, 동사형 마무리)","context":"발신자 · 핵심 맥락 1줄(65자 이내)","deadline":"YYYY-MM-DD 또는 빈 문자열(메일에 기한·일정 날짜 언급 시 추출)"}',
    '출력 형식: {"usSummary":["...","...","..."],"krSummary":["...","...","..."],"mailTasks":[...]}',
    '',
    '[시장 지표] ' + JSON.stringify(markets),
    '[미국 헤드라인] ' + usHeadlines.join(' / '),
    '[국내 헤드라인] ' + krHeadlines.join(' / '),
    '[안 읽은 이메일] ' + (unreadEmails.length ? JSON.stringify(unreadEmails) : '없음')
  ].join('\n');

  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.25 }
  };

  for (let i = 0; i < GEMINI_MODELS.length; i++) {
    const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' +
      GEMINI_MODELS[i] + ':generateContent?key=' + encodeURIComponent(apiKey);
    const res = UrlFetchApp.fetch(endpoint, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    if (res.getResponseCode() === 200) {
      const rawText = JSON.parse(res.getContentText()).candidates[0].content.parts[0].text || '';
      const cleanJson = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      return JSON.parse(cleanJson);
    }
  }
  throw new Error('Gemini API call failed');
}

function generateDailyBriefing() {
  const props = PropertiesService.getScriptProperties();
  const sheetId = (props.getProperty('SHEET_ID') || '').trim();
  const apiKey = (props.getProperty('GEMINI_API_KEY') || '').trim();
  if (!sheetId || !apiKey) throw new Error('SHEET_ID and GEMINI_API_KEY required');

  const now = new Date();
  const todayYmd = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd');
  const markets = fetchMarketQuotes();
  const usHeadlines = fetchRssTitles('https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-US&gl=US&ceid=US:en', 12);
  const krHeadlines = fetchRssTitles('https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko', 12);

  let unreadEmails = [];
  let mailScanError = '';
  try {
    unreadEmails = fetchUnreadPrimaryEmails(20);
  } catch (err) {
    mailScanError = String((err && err.message) || err).slice(0, 120);
  }

  const summary = summarizeWithGemini(apiKey, markets, usHeadlines, krHeadlines, unreadEmails, todayYmd);
  const rawMail = (unreadEmails.length > 0 && Array.isArray(summary.mailTasks)) ? summary.mailTasks.slice(0, 5) : [];
  const stamp = now.getTime().toString(36);
  const mailTasks = [];
  for (let i = 0; i < rawMail.length; i++) {
    const r = rawMail[i];
    if (!r || typeof r !== 'object') continue;
    const title = String(r.title || '').trim().slice(0, MAX_TITLE_LEN);
    if (!title) continue;
    const context = String(r.context || '').trim().slice(0, 140);
    const dl = String(r.deadline || '').trim();
    mailTasks.push({
      id: `m_${stamp}_${i}`,
      title,
      context,
      deadline: parseStrictDate(dl) ? dl : ''
    });
  }

  const updatedAt = Utilities.formatDate(now, 'Asia/Seoul', 'MM-dd HH:mm');
  const record = {
    updatedAt,
    markets,
    usSummary: Array.isArray(summary.usSummary) ? summary.usSummary.slice(0, 3) : [],
    krSummary: Array.isArray(summary.krSummary) ? summary.krSummary.slice(0, 3) : [],
    mailTasks,
    mailScannedCount: unreadEmails.length,
    mailScanError
  };

  const sheet = getBriefingSheet(sheetId);
  sheet.getRange(2, 1, 1, 2).setValues([[updatedAt, JSON.stringify(record)]]);
  return record;
}

function dismissBriefingMailTasks(sheetId, rawIds) {
  if (!sheetId || !Array.isArray(rawIds) || rawIds.length === 0) return null;
  const idSet = {};
  rawIds.slice(0, 20).forEach((id) => {
    if (typeof id === 'string' && id) idSet[id.trim()] = true;
  });
  const sheet = getBriefingSheet(sheetId);
  if (sheet.getLastRow() < 2) return null;
  const raw = sheet.getRange(2, 2).getValue();
  if (!raw) return null;
  const record = JSON.parse(String(raw));
  if (record && Array.isArray(record.mailTasks)) {
    record.mailTasks = record.mailTasks.filter((m) => m && !idSet[m.id]);
    sheet.getRange(2, 2).setValue(JSON.stringify(record));
  }
  return record;
}

// 최초 1회 Apps Script 편집기 상단에서 이 함수를 선택해 [실행]하면 매일 낮 12시 트리거가 등록됩니다.
function setupNoonBriefingTrigger() {
  ScriptApp.getProjectTriggers().forEach((t) => {
    if (t.getHandlerFunction() === 'generateDailyBriefing') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('generateDailyBriefing')
    .timeBased()
    .inTimezone('Asia/Seoul')
    .atHour(12)
    .everyDays(1)
    .create();
}

// 기존 등록된 보조 캘린더 일정 색상 일괄 반영용 1회성 함수
function applyColorsToExistingEvents() {
  const props = PropertiesService.getScriptProperties();
  const sheetId = (props.getProperty('SHEET_ID') || '').trim();
  const calendarId = (props.getProperty('CALENDAR_ID') || '').trim();
  if (!sheetId || !calendarId || calendarId === 'primary') return;

  const cal = CalendarApp.getCalendarById(calendarId);
  if (!cal) return;
  const tasks = readSheetTasks(getTasksSheet(sheetId), false);
  tasks.forEach((t) => {
    if (!t.calendarEventId || !t.deadline) return;
    try {
      const ev = cal.getEventById(t.calendarEventId);
      if (ev) ev.setColor(pickCalendarColor(t.status, t.urgent, t.important));
    } catch (_) {}
  });
}
