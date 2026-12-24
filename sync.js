(() => {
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

  const dirtyDeadlineIds = new Set();
  let lastKnownDeadlines = null;

  function snapshotDeadlines(taskList) {
    const map = {};
    if (Array.isArray(taskList)) {
      taskList.forEach((t) => {
        if (t && t.id) map[t.id] = String(t.deadline || '');
      });
    }
    lastKnownDeadlines = map;
  }

  function recordLocalDeadlineDiff(taskList) {
    if (!Array.isArray(taskList)) return;
    if (!lastKnownDeadlines) {
      snapshotDeadlines(taskList);
      return;
    }
    taskList.forEach((t) => {
      if (!t || !t.id) return;
      const cur = String(t.deadline || '');
      if (!(t.id in lastKnownDeadlines) || lastKnownDeadlines[t.id] !== cur) {
        dirtyDeadlineIds.add(t.id);
      }
      lastKnownDeadlines[t.id] = cur;
    });
  }

  if (window.__todoBridge) {
    snapshotDeadlines(window.__todoBridge.getTasks());
  }

  const pendingDismissIds = new Set();
  let dismissTimer = null;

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

  function removeMailIdFromCache(mailId) {
    try {
      const cached = JSON.parse(localStorage.getItem(BRIEF_CACHE_KEY) || 'null');
      if (cached && Array.isArray(cached.mailTasks)) {
        cached.mailTasks = cached.mailTasks.filter((m) => m && m.id !== mailId);
        rawSetItem(BRIEF_CACHE_KEY, JSON.stringify(cached));
      }
    } catch {}
  }

  async function flushDismissQueue() {
    if (pendingDismissIds.size === 0 || !loadCfg().url) return;
    if (syncing) {
      clearTimeout(dismissTimer);
      dismissTimer = setTimeout(flushDismissQueue, 350);
      return;
    }
    if (editVersion > syncedVersion) {
      await pushToSheet();
      return;
    }
    syncing = true;
    const ids = Array.from(pendingDismissIds);
    const res = await callGas({ action: 'dismissMailTasks', dismissMailIds: ids });
    syncing = false;
    if (res) {
      ids.forEach((id) => pendingDismissIds.delete(id));
    }
  }

  window.__onDismissMailTask = (mailId, viaPromote = false) => {
    if (!mailId) return;
    removeMailIdFromCache(mailId);
    if (!loadCfg().url) return;
    pendingDismissIds.add(mailId);
    if (!viaPromote) {
      clearTimeout(dismissTimer);
      dismissTimer = setTimeout(flushDismissQueue, 350);
    }
  };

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
    if (Array.isArray(data.mailTasks)) {
      const visible = data.mailTasks.filter((m) => m && !pendingDismissIds.has(m.id));
      window.__todoBridge?.setMailTasks(visible, {
        scannedCount: typeof data.mailScannedCount === 'number' ? data.mailScannedCount : null,
        updatedAt: data.updatedAt || '',
        error: data.mailScanError || ''
      });
    } else if (data.updatedAt) {
      window.__todoBridge?.setMailTasks([], {
        scannedCount: null,
        updatedAt: data.updatedAt,
        error: 'GAS 새 버전 미배포 또는 이전 브리핑 캐시입니다 (\'↻ 지금 요약\' 실행 필요)'
      });
    }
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
          pendingDismissIds.clear();
          rawSetItem(BRIEF_CACHE_KEY, JSON.stringify(res.briefing));
          renderBriefing(res.briefing);
          if (bodyEl && bodyEl.classList.contains('collapsed')) toggleBtn?.click();
          window.__showTodoToast?.('정오 브리핑 및 메일 작업 추천이 갱신되었습니다.');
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
    const dismissBatch = Array.from(pendingDismissIds);
    const dirtyDeadlines = Array.from(dirtyDeadlineIds);
    const res = await callGas({
      action: 'saveTasks',
      tasks: snapshot,
      dismissMailIds: dismissBatch,
      dirtyDeadlineIds: dirtyDeadlines
    });
    syncing = false;

    if (res) {
      dismissBatch.forEach((id) => pendingDismissIds.delete(id));
      dirtyDeadlines.forEach((id) => dirtyDeadlineIds.delete(id));
      syncedVersion = targetVersion;
      lastPullAt = Date.now();
      if (editVersion === targetVersion && Array.isArray(res.tasks)) {
        snapshotDeadlines(res.tasks);
        window.__todoBridge.applyRemoteTasks(res.tasks, true);
      } else if (editVersion > syncedVersion) {
        clearTimeout(pushTimer);
        pushTimer = setTimeout(pushToSheet, 300);
      }
    }
  }

  async function pullFromSheet(seedIfEmpty = false) {
    if (syncing || !loadCfg().url || !window.__todoBridge) return;
    if (editVersion > syncedVersion) {
      await pushToSheet();
      return;
    }
    if (pendingDismissIds.size > 0) {
      await flushDismissQueue();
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
    const localActive = window.__todoBridge.getTasks().filter((t) => t.tag !== 'deleted');
    if (seedIfEmpty && res.tasks.length === 0 && !res.hasRows && localActive.length > 0) {
      editVersion++;
      await pushToSheet();
      return;
    }
    snapshotDeadlines(res.tasks);
    window.__todoBridge.applyRemoteTasks(res.tasks, true);
  }

  localStorage.setItem = function (key, value) {
    rawSetItem(key, value);
    if (key === TASK_STORAGE_KEY) {
      if (window.__skipNextCloudPush) {
        window.__skipNextCloudPush = false;
        try { snapshotDeadlines(JSON.parse(value)); } catch {}
        return;
      }
      try { recordLocalDeadlineDiff(JSON.parse(value)); } catch {}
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
    pendingDismissIds.clear();
    dirtyDeadlineIds.clear();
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
    if (!loadCfg().url) return;
    if (editVersion > syncedVersion) {
      pushToSheet();
    } else if (pendingDismissIds.size > 0) {
      flushDismissQueue();
    }
  });
})();
