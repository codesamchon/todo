(() => {
 // sync.js - 상단 상수 선언부 교체
  const TASK_STORAGE_KEY = 'eisenhower_todo_tasks_v1';
  const CFG_KEY = 'todo_gas_sync_cfg';
  const BRIEF_CACHE_KEY = 'todo_daily_briefing_v1';
  const BRIEF_COLLAPSE_KEY = 'todo_briefing_collapsed_v1';
  const rawSetItem = localStorage.setItem.bind(localStorage);

  let editVersion = 0;
  let syncedVersion = 0;
  let pushTimer = null;
  let lastPullAt = 0;
  let syncing = false;

  const loadCfg = () => {
    try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch { return {}; }
  };
  const saveCfg = (v) => rawSetItem(CFG_KEY, JSON.stringify(v));

  const badgeEl = document.getElementById('gasSyncBadge');
  function setBadge(text, state = '') {
    if (!badgeEl) return;
    badgeEl.textContent = text;
    badgeEl.className = 'sync-pill' + (state ? ` ${state}` : '');
  }

// sync.js - setBadge 함수 바로 아래에 추가
  function renderBriefing(data) {
    if (!data || typeof data !== 'object') return;
    const timeEl = document.getElementById('briefingTime');
    const stripEl = document.getElementById('marketStrip');
    const usEl = document.getElementById('usNewsList');
    const krEl = document.getElementById('krNewsList');
    if (!stripEl || !usEl || !krEl) return;

    if (timeEl && data.updatedAt) timeEl.textContent = `${data.updatedAt} 기준`;

    if (Array.isArray(data.markets) && data.markets.length > 0) {
      stripEl.innerHTML = '';
      data.markets.forEach((m) => {
        const chip = document.createElement('span');
        chip.className = 'market-chip';
        const dir = Number(m.changePct) > 0 ? 'up' : Number(m.changePct) < 0 ? 'down' : '';
        const arrow = Number(m.changePct) > 0 ? '▲' : Number(m.changePct) < 0 ? '▼' : '';
        const pctStr = m.changeText || (m.changePct !== undefined ? `${arrow} ${Math.abs(Number(m.changePct)).toFixed(2)}%` : '-');
        chip.innerHTML = `<span class="m-name"></span><span class="m-val"></span><span class="m-chg ${dir}"></span>`;
        chip.children[0].textContent = m.label || '';
        chip.children[1].textContent = m.priceText || '-';
        chip.children[2].textContent = pctStr;
        stripEl.appendChild(chip);
      });
    }

    const fillList = (ul, arr, fallback) => {
      ul.innerHTML = '';
      const items = Array.isArray(arr) && arr.length ? arr : [fallback];
      items.slice(0, 3).forEach((line) => {
        const li = document.createElement('li');
        li.textContent = String(line || '').trim();
        ul.appendChild(li);
      });
    };

    fillList(usEl, data.usSummary, '요약된 미국 증시·경제 뉴스가 없습니다.');
    fillList(krEl, data.krSummary, '요약된 국내 주요 뉴스가 없습니다.');
  }

  function initBriefingUi() {
    try {
      const cached = JSON.parse(localStorage.getItem(BRIEF_CACHE_KEY) || 'null');
      if (cached) renderBriefing(cached);
    } catch {}

    const bodyEl = document.getElementById('briefingBody');
    const toggleBtn = document.getElementById('toggleBriefingBtn');
    const runBtn = document.getElementById('runBriefingBtn');
    const savedCollapsed = localStorage.getItem(BRIEF_COLLAPSE_KEY);
    const isCollapsed = savedCollapsed === null ? window.innerWidth <= 640 : savedCollapsed === '1';

    if (bodyEl && toggleBtn) {
      bodyEl.classList.toggle('collapsed', isCollapsed);
      toggleBtn.textContent = isCollapsed ? '펼치기' : '접기';
      toggleBtn.setAttribute('aria-expanded', String(!isCollapsed));
      toggleBtn.addEventListener('click', () => {
        const next = !bodyEl.classList.contains('collapsed');
        bodyEl.classList.toggle('collapsed', next);
        toggleBtn.textContent = next ? '펼치기' : '접기';
        toggleBtn.setAttribute('aria-expanded', String(!next));
        rawSetItem(BRIEF_COLLAPSE_KEY, next ? '1' : '0');
      });
    }

    if (runBtn) {
      runBtn.addEventListener('click', async () => {
        if (!loadCfg().url) {
          window.__showTodoToast?.('먼저 ☁️ 시트·캘린더 연동 설정을 입력해 주세요.');
          return;
        }
        runBtn.disabled = true;
        runBtn.textContent = '요약 중...';
        const res = await callGas({ action: 'refreshBriefing' });
        runBtn.disabled = false;
        runBtn.textContent = '↻ 지금 요약';
        if (res && res.briefing) {
          rawSetItem(BRIEF_CACHE_KEY, JSON.stringify(res.briefing));
          renderBriefing(res.briefing);
          if (bodyEl && bodyEl.classList.contains('collapsed')) toggleBtn?.click();
          window.__showTodoToast?.('정오 브리핑이 새로 생성되었습니다.');
        }
      });
    }
  }
  initBriefingUi();

  async function callGas(payload) {
    const cfg = loadCfg();
    if (!cfg.url) return null;
    setBadge('동기화 중...');
    try {
      const res = await fetch(cfg.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ...payload, token: cfg.token || '' }),
        redirect: 'follow',
        credentials: 'omit'
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'GAS 응답 오류');
      setBadge('시트·캘린더 동기화됨', 'ok');
      return json;
    } catch (err) {
      console.error('[GAS DB Sync]', err);
      const msg = err && err.message ? err.message : '동기화 실패';
      setBadge(`오류: ${msg}`, 'err');
      return null;
    }
  }

  function schedulePush() {
    if (!loadCfg().url) return;
    editVersion++;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushToSheet, 450);
  }

  async function pushToSheet() {
    if (syncing || !loadCfg().url || !window.__todoBridge) return;
    syncing = true;
    const targetVersion = editVersion;
    const snapshot = window.__todoBridge.getTasks();
    const res = await callGas({ action: 'saveTasks', tasks: snapshot });
    syncing = false;

    if (res) {
      syncedVersion = targetVersion;
      lastPullAt = Date.now();
      if (editVersion === targetVersion && Array.isArray(res.tasks)) {
        window.__todoBridge.applyRemoteTasks(res.tasks, false);
      } else if (editVersion > syncedVersion) {
        clearTimeout(pushTimer);
        pushTimer = setTimeout(pushToSheet, 300);
      }
    }
  }

// sync.js - pullFromSheet 함수 전체 교체
  async function pullFromSheet(seedIfEmpty = false) {
    if (syncing || !loadCfg().url || !window.__todoBridge) return;
    if (editVersion > syncedVersion) {
      await pushToSheet();
      return;
    }
    syncing = true;
    const res = await callGas({ action: 'loadTasks' });
    syncing = false;

    if (!res) return;
    if (res.briefing) {
      rawSetItem(BRIEF_CACHE_KEY, JSON.stringify(res.briefing));
      renderBriefing(res.briefing);
    }
    if (!Array.isArray(res.tasks)) return;
    if (editVersion > syncedVersion) {
      await pushToSheet();
      return;
    }

    lastPullAt = Date.now();
    const localTasks = window.__todoBridge.getTasks();
    if (seedIfEmpty && res.tasks.length === 0 && localTasks.length > 0) {
      editVersion++;
      await pushToSheet();
      return;
    }
    window.__todoBridge.applyRemoteTasks(res.tasks, true);
  }

  localStorage.setItem = function (key, value) {
    rawSetItem(key, value);
    if (key === TASK_STORAGE_KEY) {
      if (window.__skipNextCloudPush) {
        window.__skipNextCloudPush = false;
        return;
      }
      schedulePush();
    }
  };

  const gasModal = document.getElementById('gasConfigModal');
  const initCfg = loadCfg();
  if (initCfg.url) {
    setBadge('연동 켜짐', 'ok');
    pullFromSheet(true);
  }

  document.getElementById('openGasCfgBtn').addEventListener('click', () => {
    const cur = loadCfg();
    document.getElementById('gasUrlInput').value = cur.url || '';
    document.getElementById('gasTokenInput').value = cur.token || '';
    gasModal.showModal();
  });

  document.getElementById('refreshCloudBtn').addEventListener('click', () => {
    if (!loadCfg().url) {
      if (window.__showTodoToast) window.__showTodoToast('먼저 ☁️ 시트·캘린더 연동 설정을 입력해 주세요.');
      return;
    }
    pullFromSheet(false);
  });

  document.getElementById('gasCancelBtn').addEventListener('click', () => gasModal.close());

  document.getElementById('gasClearBtn').addEventListener('click', () => {
    saveCfg({ url: '', token: '' });
    syncedVersion = editVersion;
    setBadge('연동 꺼짐');
    gasModal.close();
    if (window.__showTodoToast) window.__showTodoToast('시트·캘린더 연동이 해제되었습니다.');
  });

  document.getElementById('gasCfgForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = document.getElementById('gasUrlInput').value.trim();
    const token = document.getElementById('gasTokenInput').value.trim();
    saveCfg({ url, token });
    gasModal.close();
    if (!url) {
      setBadge('연동 꺼짐');
      return;
    }
    setBadge('연동 켜짐', 'ok');
    pullFromSheet(true);
    if (window.__showTodoToast) window.__showTodoToast('시트 DB 및 캘린더 동기화를 시작합니다.');
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && loadCfg().url && Date.now() - lastPullAt > 5000) {
      pullFromSheet(false);
    }
  });

  window.addEventListener('online', () => {
    if (loadCfg().url && editVersion > syncedVersion) {
      pushToSheet();
    }
  });
})();