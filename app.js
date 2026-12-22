(() => {
  const STORAGE_KEY = 'eisenhower_todo_tasks_v1';
  const UI_PREF_KEY = 'eisenhower_todo_ui_pref_v1';
  const VALID_STATUSES = ['to do', 'doing', 'done', 'on hold'];

  let tasks = [];
  let hideDone = false;
  let draggedTaskId = null;
  let toastTimer = null;

  const showToast = (msg) => {
    const el = document.getElementById('toastBox');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2300);
  };
  window.__showTodoToast = showToast;

  const uid = () => 't_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);

  function sanitizeTask(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const title = String(raw.title || '').trim().slice(0, 120);
    if (!title) return null;
    const status = VALID_STATUSES.includes(raw.status) ? raw.status : 'to do';
    const deadline = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.deadline || '')) ? String(raw.deadline) : '';
    return {
      id: String(raw.id || uid()).slice(0, 64),
      title,
      urgent: Boolean(raw.urgent),
      important: Boolean(raw.important),
      status,
      deadline,
      createdAt: Number(raw.createdAt) || Date.now(),
      calendarEventId: typeof raw.calendarEventId === 'string' ? raw.calendarEventId.trim().slice(0, 256) : ''
    };
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      if (Array.isArray(saved)) {
        tasks = saved.map(sanitizeTask).filter(Boolean);
      }
    } catch {
      tasks = [];
    }
    try {
      const pref = JSON.parse(localStorage.getItem(UI_PREF_KEY) || '{}');
      hideDone = Boolean(pref.hideDone);
    } catch {
      hideDone = false;
    }
  }

  function saveTasks(skipCloud = false) {
    if (skipCloud) window.__skipNextCloudPush = true;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  }

  function savePref() {
    localStorage.setItem(UI_PREF_KEY, JSON.stringify({ hideDone }));
  }

  window.__todoBridge = {
    getTasks: () => tasks.map((t) => ({ ...t })),
    applyRemoteTasks: (remoteList, rerender = true) => {
      tasks = (Array.isArray(remoteList) ? remoteList : []).map(sanitizeTask).filter(Boolean);
      saveTasks(true);
      if (rerender) renderAll();
    }
  };

  function calcDdayInfo(ymd) {
    if (!ymd) return null;
    const [y, m, d] = ymd.split('-').map(Number);
    const target = new Date(y, m - 1, d);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((target - today) / 86400000);

    if (diffDays < 0) {
      return { label: `D+${Math.abs(diffDays)} 초과 · ${ymd}`, cls: 'overdue' };
    }
    if (diffDays === 0) {
      return { label: `D-Day · ${ymd}`, cls: 'dday' };
    }
    return { label: `D-${diffDays} · ${ymd}`, cls: '' };
  }

  function sortTasksForMatrix(list) {
    return [...list].sort((a, b) => {
      const aDone = a.status === 'done' ? 1 : 0;
      const bDone = b.status === 'done' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;

      const aHas = a.deadline ? 0 : 1;
      const bHas = b.deadline ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;

      if (a.deadline && b.deadline && a.deadline !== b.deadline) {
        return a.deadline.localeCompare(b.deadline);
      }
      return a.createdAt - b.createdAt;
    });
  }

  function sortTasksForStatus(list) {
    return [...list].sort((a, b) => {
      const aHas = a.deadline ? 0 : 1;
      const bHas = b.deadline ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;

      if (a.deadline && b.deadline && a.deadline !== b.deadline) {
        return a.deadline.localeCompare(b.deadline);
      }
      return a.createdAt - b.createdAt;
    });
  }

  function applyZoneDrop(taskId, zone) {
    const target = tasks.find((t) => t.id === taskId);
    if (!target || !zone) return;
    const zoneType = zone.dataset.zoneType;
    if (zoneType === 'quadrant') {
      const nextUrgent = zone.dataset.urgent === 'true';
      const nextImportant = zone.dataset.important === 'true';
      if (target.urgent !== nextUrgent || target.important !== nextImportant) {
        target.urgent = nextUrgent;
        target.important = nextImportant;
        saveTasks();
        renderAll();
      }
    } else if (zoneType === 'status') {
      const nextStatus = zone.dataset.status;
      if (VALID_STATUSES.includes(nextStatus) && target.status !== nextStatus) {
        target.status = nextStatus;
        saveTasks();
        renderAll();
      }
    }
  }

  function createTouchGrip(card, task) {
    const grip = document.createElement('span');
    grip.className = 'drag-handle';
    grip.textContent = '⠿';
    grip.title = '드래그하여 이동';
    let ghost = null;
    let activeZone = null;

    grip.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      card.classList.add('dragging');
      ghost = document.createElement('div');
      ghost.className = 'touch-ghost';
      ghost.textContent = task.title;
      ghost.style.left = `${t.clientX + 10}px`;
      ghost.style.top = `${t.clientY - 16}px`;
      document.body.appendChild(ghost);
    }, { passive: true });

    grip.addEventListener('touchmove', (e) => {
      if (!ghost) return;
      e.preventDefault();
      const t = e.touches[0];
      ghost.style.left = `${t.clientX + 10}px`;
      ghost.style.top = `${t.clientY - 16}px`;

      if (t.clientY < 60) window.scrollBy(0, -14);
      else if (t.clientY > window.innerHeight - 60) window.scrollBy(0, 14);

      const el = document.elementFromPoint(t.clientX, t.clientY);
      const zone = el ? el.closest('.drop-zone') : null;
      if (activeZone && activeZone !== zone) activeZone.classList.remove('drag-over');
      if (zone) zone.classList.add('drag-over');
      activeZone = zone;
    }, { passive: false });

    const finishTouch = (shouldDrop) => {
      if (!ghost) return;
      ghost.remove();
      ghost = null;
      card.classList.remove('dragging');
      if (activeZone) {
        activeZone.classList.remove('drag-over');
        const dropTarget = activeZone;
        activeZone = null;
        if (shouldDrop) applyZoneDrop(task.id, dropTarget);
      }
    };

    grip.addEventListener('touchend', () => finishTouch(true));
    grip.addEventListener('touchcancel', () => finishTouch(false));
    return grip;
  }

  function createQuadrantSelect(task) {
    const sel = document.createElement('select');
    sel.className = 'inline-quadrant';
    sel.ariaLabel = '4분면 변경';
    [
      { v: 'true|true', l: 'Q1 급함·중요' },
      { v: 'false|true', l: 'Q2 안급함·중요' },
      { v: 'true|false', l: 'Q3 급함·안중요' },
      { v: 'false|false', l: 'Q4 안급함·안중요' }
    ].forEach(({ v, l }) => {
      const opt = document.createElement('option');
      opt.value = v;
      opt.textContent = l;
      if (`${task.urgent}|${task.important}` === v) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', () => {
      const [u, i] = sel.value.split('|');
      task.urgent = u === 'true';
      task.important = i === 'true';
      saveTasks();
      renderAll();
    });
    return sel;
  }

  function createCardElement(task) {
    const card = document.createElement('div');
    card.className = 'task-card' + (task.status === 'done' ? ' is-done' : '');
    card.draggable = true;
    card.dataset.id = task.id;

    card.addEventListener('dragstart', (e) => {
      draggedTaskId = task.id;
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', task.id);
    });

    card.addEventListener('dragend', () => {
      draggedTaskId = null;
      card.classList.remove('dragging');
      document.querySelectorAll('.drop-zone.drag-over').forEach((z) => z.classList.remove('drag-over'));
    });

    const top = document.createElement('div');
    top.className = 'card-top';

    const grip = createTouchGrip(card, task);

    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.className = 'done-check';
    chk.checked = task.status === 'done';
    chk.title = '완료 체크';
    chk.addEventListener('change', () => {
      task.status = chk.checked ? 'done' : 'to do';
      saveTasks();
      renderAll();
    });

    const titleEl = document.createElement('div');
    titleEl.className = 'task-title';
    titleEl.textContent = task.title;

    top.append(grip, chk, titleEl);

    const meta = document.createElement('div');
    meta.className = 'card-meta';

    const badges = document.createElement('div');
    badges.className = 'badges-wrap';

    const dday = calcDdayInfo(task.deadline);
    if (dday) {
      const dTag = document.createElement('span');
      dTag.className = 'tag' + (dday.cls && task.status !== 'done' ? ` ${dday.cls}` : '');
      dTag.textContent = dday.label;
      badges.appendChild(dTag);
    }

    const actions = document.createElement('div');
    actions.className = 'card-actions';

    const quadSelect = createQuadrantSelect(task);

    const statusSelect = document.createElement('select');
    statusSelect.className = 'inline-status';
    statusSelect.ariaLabel = '상태 변경';
    [
      { v: 'to do', l: 'To Do' },
      { v: 'doing', l: 'Doing' },
      { v: 'done', l: 'Done' },
      { v: 'on hold', l: 'On Hold' }
    ].forEach(({ v, l }) => {
      const opt = document.createElement('option');
      opt.value = v;
      opt.textContent = l;
      if (task.status === v) opt.selected = true;
      statusSelect.appendChild(opt);
    });
    statusSelect.addEventListener('change', () => {
      task.status = statusSelect.value;
      saveTasks();
      renderAll();
    });

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'icon-btn';
    editBtn.textContent = '수정';
    editBtn.addEventListener('click', () => openEditModal(task.id));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'icon-btn del';
    delBtn.textContent = '삭제';
    delBtn.addEventListener('click', () => {
      tasks = tasks.filter((t) => t.id !== task.id);
      saveTasks();
      renderAll();
      showToast('항목이 삭제되었습니다.');
    });

    actions.append(quadSelect, statusSelect, editBtn, delBtn);
    meta.append(badges, actions);
    card.append(top, meta);
    return card;
  }

  function renderList(containerId, items, emptyMsg) {
    const container = document.getElementById(containerId);
    container.innerHTML = '';
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-hint';
      empty.textContent = emptyMsg;
      container.appendChild(empty);
      return;
    }
    items.forEach((t) => container.appendChild(createCardElement(t)));
  }

  function renderAll() {
    const toggleBtn = document.getElementById('toggleDoneBtn');
    toggleBtn.textContent = hideDone ? '완료 항목 보기' : '완료 항목 숨기기';

    const visibleForMatrix = hideDone ? tasks.filter((t) => t.status !== 'done') : tasks;

    const q1 = sortTasksForMatrix(visibleForMatrix.filter((t) => t.urgent && t.important));
    const q2 = sortTasksForMatrix(visibleForMatrix.filter((t) => !t.urgent && t.important));
    const q3 = sortTasksForMatrix(visibleForMatrix.filter((t) => t.urgent && !t.important));
    const q4 = sortTasksForMatrix(visibleForMatrix.filter((t) => !t.urgent && !t.important));

    renderList('list-q1', q1, '급하고 중요한 일이 없습니다');
    renderList('list-q2', q2, '계획할 중요 항목이 없습니다');
    renderList('list-q3', q3, '급한 일반 항목이 없습니다');
    renderList('list-q4', q4, '항목이 없습니다');

    document.querySelector('[data-count-for="q1"]').textContent = q1.length;
    document.querySelector('[data-count-for="q2"]').textContent = q2.length;
    document.querySelector('[data-count-for="q3"]').textContent = q3.length;
    document.querySelector('[data-count-for="q4"]').textContent = q4.length;

    const sTodo = sortTasksForStatus(tasks.filter((t) => t.status === 'to do'));
    const sDoing = sortTasksForStatus(tasks.filter((t) => t.status === 'doing'));
    const sDone = hideDone ? [] : sortTasksForStatus(tasks.filter((t) => t.status === 'done'));
    const sHold = sortTasksForStatus(tasks.filter((t) => t.status === 'on hold'));

    renderList('list-todo', sTodo, '대기 중인 항목 없음');
    renderList('list-doing', sDoing, '진행 중인 항목 없음');
    renderList('list-done', sDone, hideDone ? '완료 항목 숨김 상태' : '완료된 항목 없음');
    renderList('list-onhold', sHold, '보류 중인 항목 없음');

    document.querySelector('[data-count-for="to do"]').textContent = sTodo.length;
    document.querySelector('[data-count-for="doing"]').textContent = sDoing.length;
    document.querySelector('[data-count-for="done"]').textContent = tasks.filter((t) => t.status === 'done').length;
    document.querySelector('[data-count-for="on hold"]').textContent = sHold.length;
  }

  function setupDropZones() {
    document.querySelectorAll('.drop-zone').forEach((zone) => {
      zone.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        zone.classList.add('drag-over');
      });

      zone.addEventListener('dragleave', (e) => {
        if (!zone.contains(e.relatedTarget)) {
          zone.classList.remove('drag-over');
        }
      });

      zone.addEventListener('drop', (e) => {
        e.preventDefault();
        zone.classList.remove('drag-over');
        const id = draggedTaskId || e.dataTransfer.getData('text/plain');
        applyZoneDrop(id, zone);
      });
    });
  }

  document.getElementById('addTaskForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const titleInput = document.getElementById('taskTitleInput');
    const title = titleInput.value.trim();
    if (!title) return;

    const [uStr, iStr] = document.getElementById('taskPairInput').value.split('|');
    const status = document.getElementById('taskStatusInput').value;
    const deadline = document.getElementById('taskDeadlineInput').value;

    tasks.push({
      id: uid(),
      title: title.slice(0, 120),
      urgent: uStr === 'true',
      important: iStr === 'true',
      status: VALID_STATUSES.includes(status) ? status : 'to do',
      deadline: deadline || '',
      createdAt: Date.now(),
      calendarEventId: ''
    });

    titleInput.value = '';
    document.getElementById('taskDeadlineInput').value = '';
    saveTasks();
    renderAll();
    showToast('새 할 일이 추가되었습니다.');
  });

  const editModal = document.getElementById('editModal');
  function openEditModal(taskId) {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    document.getElementById('editTaskId').value = task.id;
    document.getElementById('editTitleInput').value = task.title;
    document.getElementById('editPairInput').value = `${task.urgent}|${task.important}`;
    document.getElementById('editStatusInput').value = task.status;
    document.getElementById('editDeadlineInput').value = task.deadline || '';
    editModal.showModal();
  }

  document.getElementById('clearDeadlineBtn').addEventListener('click', () => {
    document.getElementById('editDeadlineInput').value = '';
  });

  document.getElementById('cancelEditBtn').addEventListener('click', () => editModal.close());

  document.getElementById('editTaskForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('editTaskId').value;
    const task = tasks.find((t) => t.id === id);
    if (!task) return;

    const nextTitle = document.getElementById('editTitleInput').value.trim().slice(0, 120);
    if (!nextTitle) return;

    const [uStr, iStr] = document.getElementById('editPairInput').value.split('|');
    task.title = nextTitle;
    task.urgent = uStr === 'true';
    task.important = iStr === 'true';
    task.status = document.getElementById('editStatusInput').value;
    task.deadline = document.getElementById('editDeadlineInput').value || '';

    editModal.close();
    saveTasks();
    renderAll();
    showToast('수정 내용이 저장되었습니다.');
  });

  document.getElementById('toggleDoneBtn').addEventListener('click', () => {
    hideDone = !hideDone;
    savePref();
    renderAll();
  });

  const confirmDeleteModal = document.getElementById('confirmDeleteModal');
  document.getElementById('bulkDeleteDoneBtn').addEventListener('click', () => {
    const doneCount = tasks.filter((t) => t.status === 'done').length;
    if (doneCount === 0) {
      showToast('삭제할 완료(Done) 항목이 없습니다.');
      return;
    }
    document.getElementById('confirmDeleteDesc').textContent =
      `완료(Done) 상태인 ${doneCount}개 항목을 모두 삭제하시겠습니까? 연동된 시트 DB 및 구글 캘린더 일정도 함께 제거됩니다.`;
    confirmDeleteModal.showModal();
  });

  document.getElementById('cancelBulkDeleteBtn').addEventListener('click', () => confirmDeleteModal.close());
  document.getElementById('confirmBulkDeleteBtn').addEventListener('click', () => {
    tasks = tasks.filter((t) => t.status !== 'done');
    confirmDeleteModal.close();
    saveTasks();
    renderAll();
    showToast('완료 항목이 일괄 삭제되었습니다.');
  });

  document.getElementById('exportJsonBtn').addEventListener('click', () => {
    const payload = JSON.stringify(tasks, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `todo-matrix-${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('JSON 파일을 내보냈습니다.');
  });

  const importFileInput = document.getElementById('importFileInput');
  document.getElementById('importJsonBtn').addEventListener('click', () => importFileInput.click());
  importFileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '[]'));
        const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.tasks) ? parsed.tasks : null);
        if (!arr) throw new Error('Invalid JSON structure');
        tasks = arr.map(sanitizeTask).filter(Boolean);
        saveTasks();
        renderAll();
        showToast(`${tasks.length}개 항목을 불러왔습니다.`);
      } catch {
        showToast('유효한 To-Do JSON 파일이 아닙니다.');
      } finally {
        importFileInput.value = '';
      }
    };
    reader.readAsText(file);
  });

  loadState();
  setupDropZones();
  renderAll();
})();