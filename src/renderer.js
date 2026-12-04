// @ts-check

(function () {
  /** @type {PomomoWindow} */
  const win = /** @type {PomomoWindow} */ (/** @type {unknown} */ (window));

  // DOM Element References
  const queueEl = document.getElementById('queue');
  const timerCardEl = document.getElementById('timer-card');
  const currentStepEl = document.getElementById('current-step');
  const timeDisplayEl = document.getElementById('time-display');
  const stepBadgeEl = document.getElementById('step-badge');
  const progressRingBar = /** @type {SVGCircleElement | null} */ (
    /** @type {unknown} */ (document.getElementById('progress-ring-bar'))
  );
  const queueCountBadge = document.getElementById('queue-count-badge');
  const totalDurationEl = document.getElementById('total-duration');
  const endTimeEl = document.getElementById('end-time');

  // Buttons
  const playPauseBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('play-pause-btn'));
  const resetBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('reset-btn'));
  const skipBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('skip-btn'));
  const minimizeBtn = document.getElementById('minimize-btn');
  const pinBtn = document.getElementById('pin-btn');
  const settingsBtn = document.getElementById('settings-btn');
  const closeWindowBtn = document.getElementById('close-window-btn');
  const toggleQueueBtn = document.getElementById('toggle-queue-btn');
  const openAddBlockBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('open-add-block-btn'));
  const clearQueueBtn = document.getElementById('clear-queue-btn');
  const presetsToggleBtn = document.getElementById('presets-toggle-btn');
  const presetsPanel = document.getElementById('presets-panel');
  const savePresetBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('save-preset-btn'));
  const savePresetForm = document.getElementById('save-preset-form');
  const presetNameInput = /** @type {HTMLInputElement | null} */ (document.getElementById('preset-name-input'));
  const cancelPresetSaveBtn = document.getElementById('cancel-preset-save-btn');
  const confirmPresetSaveBtn = document.getElementById('confirm-preset-save-btn');
  const presetsChipsEl = document.getElementById('presets-chips');

  // Completion Banner
  const sessionCompletedBanner = document.getElementById('session-completed-banner');
  const completedStatsText = document.getElementById('completed-stats-text');
  const repeatSessionBtn = document.getElementById('repeat-session-btn');
  const dismissCompletedBtn = document.getElementById('dismiss-completed-btn');

  // Inline Edit Modal
  const editBlockModal = document.getElementById('edit-block-modal');
  const editBlockName = /** @type {HTMLInputElement | null} */ (document.getElementById('edit-block-name'));
  const editBlockMinutes = /** @type {HTMLInputElement | null} */ (document.getElementById('edit-block-minutes'));
  const editDurationPresetsEl = document.getElementById('edit-duration-presets');
  const editBlockErrorEl = document.getElementById('edit-block-error');
  const saveEditBtn = document.getElementById('save-edit-btn');
  const cancelEditBtn = document.getElementById('cancel-edit-btn');
  const closeEditBtn = document.getElementById('close-edit-btn');

  // In-App Confirm Modal
  const confirmModal = document.getElementById('confirm-modal');
  const confirmModalTitle = document.getElementById('confirm-modal-title');
  const confirmModalMessage = document.getElementById('confirm-modal-message');
  const closeConfirmBtn = document.getElementById('close-confirm-btn');
  const cancelConfirmBtn = document.getElementById('cancel-confirm-btn');
  const okConfirmBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('ok-confirm-btn'));

  if (
    !queueEl ||
    !currentStepEl ||
    !timeDisplayEl ||
    !stepBadgeEl ||
    !progressRingBar ||
    !queueCountBadge ||
    !totalDurationEl ||
    !endTimeEl ||
    !playPauseBtn ||
    !resetBtn ||
    !skipBtn ||
    !minimizeBtn ||
    !pinBtn ||
    !settingsBtn ||
    !closeWindowBtn ||
    !toggleQueueBtn ||
    !openAddBlockBtn ||
    !clearQueueBtn ||
    !presetsToggleBtn ||
    !presetsPanel ||
    !savePresetBtn ||
    !savePresetForm ||
    !presetNameInput ||
    !cancelPresetSaveBtn ||
    !confirmPresetSaveBtn ||
    !presetsChipsEl ||
    !sessionCompletedBanner ||
    !completedStatsText ||
    !repeatSessionBtn ||
    !dismissCompletedBtn ||
    !editBlockModal ||
    !editBlockName ||
    !editBlockMinutes ||
    !saveEditBtn ||
    !cancelEditBtn ||
    !closeEditBtn ||
    !confirmModal ||
    !confirmModalTitle ||
    !confirmModalMessage ||
    !closeConfirmBtn ||
    !cancelConfirmBtn ||
    !okConfirmBtn
  ) {
    console.error('[Pomomo] Critical DOM elements missing during initialization.');
    return;
  }

  // Constants (caps match Rust storage.rs)
  const STORAGE_KEY = 'pomomo_state_v1';
  const PRESETS_STORAGE_KEY = 'pomomo_custom_presets_v1';
  const MAX_STEPS = 500;
  const MAX_PRESETS = 50;
  const CIRCUMFERENCE = 465; // 2 * PI * 74 approx
  const SLEEP_GAP_THRESHOLD_MS = 15000;

  /** @param {string} str */
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Application State
  /** @type {{
   *   steps: Step[],
   *   presets: Preset[],
   *   activeId: string | null,
   *   timerId: number | null,
   *   isPaused: boolean,
   *   remainingSeconds: number,
   *   targetEndTime: number | null,
   *   lastTickAt: number | null,
   *   finishedIds: Set<string>,
   *   editingBlockId: string | null
   * }} */
  const state = {
    steps: [],
    presets: [],
    activeId: null,
    timerId: null,
    isPaused: false,
    remainingSeconds: 0,
    targetEndTime: null,
    lastTickAt: null,
    finishedIds: new Set(),
    editingBlockId: null,
  };

  /** @type {(() => void) | null} */
  let pendingConfirmAction = null;
  let hasUserMutated = false;
  let hasPresetsMutated = false;
  let sessionVersion = 0;

  // View diff caches to avoid redundant DOM work
  let lastRenderedSecond = -1;
  let lastRenderedStepKey = '';
  let lastRenderedTotalText = '';
  let lastRenderedEndText = '';
  let lastRenderedTitle = '';

  // Drag state
  /** @type {string | null} */
  let draggedStepId = null;
  /** @type {{ targetId: string, position: 'top' | 'bottom' } | null} */
  let dropPlacement = null;

  function markMutated() {
    hasUserMutated = true;
  }

  function markPresetsMutated() {
    hasPresetsMutated = true;
  }

  function bumpSessionVersion() {
    sessionVersion += 1;
  }

  /**
   * @param {{ title: string, message: string, confirmLabel?: string, onConfirm?: () => void }} opts
   */
  function openConfirmModal({ title, message, confirmLabel, onConfirm }) {
    if (!confirmModal || !confirmModalTitle || !confirmModalMessage || !okConfirmBtn) return;
    confirmModalTitle.textContent = title;
    confirmModalMessage.textContent = message;
    okConfirmBtn.textContent = confirmLabel || 'Confirm';
    pendingConfirmAction = onConfirm || null;
    if (win.PomomoModal) {
      win.PomomoModal.open(confirmModal, okConfirmBtn);
    } else {
      confirmModal.classList.remove('hidden');
      okConfirmBtn.focus();
    }
  }

  function closeConfirmModal() {
    pendingConfirmAction = null;
    if (win.PomomoModal) {
      win.PomomoModal.close(confirmModal);
    } else if (confirmModal) {
      confirmModal.classList.add('hidden');
    }
  }

  function isAnyModalOpen() {
    return (
      !editBlockModal?.classList.contains('hidden') ||
      !confirmModal?.classList.contains('hidden') ||
      Boolean(win.PomomoAddBlock && win.PomomoAddBlock.isOpen()) ||
      Boolean(win.PomomoSettings && win.PomomoSettings.isOpen())
    );
  }

  /**
   * Play completion sound reusing shared audio helper and already-fetched settings when available.
   * @param {Partial<Settings> | null} [cachedSettings]
   */
  async function playFinishSound(cachedSettings = null) {
    try {
      const settings = cachedSettings || (await win.appAPI.getSettings()) || {};
      if (settings.soundEnabled === false) {
        return;
      }
      if (win.PomomoAudio) {
        await win.PomomoAudio.playChime(settings.volume);
      }
    } catch (err) {
      console.error('Failed to play finish sound:', err);
    }
  }

  // Atomic Disk Persistence & State Engine
  /** @type {number | null} */
  let diskSaveTimer = null;
  /** @type {QueueState | null} */
  let pendingDiskPayload = null;

  /** @returns {QueueState} */
  function buildPersistPayload() {
    return {
      steps: state.steps,
      activeId: state.activeId,
      finishedIds: Array.from(state.finishedIds),
      remainingSeconds: state.remainingSeconds,
      isPaused: state.isPaused,
    };
  }

  /** @param {QueueState} data */
  function debouncedDiskSave(data) {
    pendingDiskPayload = data;
    if (diskSaveTimer !== null) {
      clearTimeout(diskSaveTimer);
    }
    diskSaveTimer = win.setTimeout(() => {
      diskSaveTimer = null;
      const payload = pendingDiskPayload;
      pendingDiskPayload = null;
      if (payload && win.appAPI && win.appAPI.saveQueueState) {
        win.appAPI.saveQueueState(payload);
      }
    }, 120);
  }

  async function flushDiskSave() {
    if (diskSaveTimer !== null) {
      clearTimeout(diskSaveTimer);
      diskSaveTimer = null;
    }
    const payload = pendingDiskPayload || buildPersistPayload();
    pendingDiskPayload = null;
    if (win.appAPI && win.appAPI.saveQueueState) {
      await win.appAPI.saveQueueState(payload);
    }
  }

  /**
   * Persists state to localStorage synchronously and writes to disk either immediately
   * (for discrete mutations) or debounced (for background ticks).
   * @param {boolean} [immediate=false]
   */
  function saveState(immediate = false) {
    try {
      const dataToSave = buildPersistPayload();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(dataToSave));
      if (immediate) {
        pendingDiskPayload = dataToSave;
        flushDiskSave();
      } else {
        debouncedDiskSave(dataToSave);
      }
    } catch (e) {
      console.error('Failed to save state', e);
    }
  }

  /**
   * Safely hydrates and clamps remainingSeconds from persisted state.
   * @param {unknown} rawSeconds
   * @param {Step} step
   * @returns {number}
   */
  function resolveRemainingSeconds(rawSeconds, step) {
    const maxSeconds = step.duration * 60;
    if (typeof rawSeconds === 'number' && Number.isFinite(rawSeconds) && rawSeconds > 0) {
      return Math.min(maxSeconds, Math.round(rawSeconds));
    }
    return maxSeconds;
  }

  async function loadSavedState() {
    try {
      let parsed = null;
      if (win.appAPI && win.appAPI.getQueueState) {
        parsed = await win.appAPI.getQueueState();
      }

      if (hasUserMutated) {
        return;
      }

      if (!parsed) {
        const cachedRaw = localStorage.getItem(STORAGE_KEY);
        if (cachedRaw) {
          try {
            parsed = JSON.parse(cachedRaw);
            if (parsed && win.appAPI && win.appAPI.saveQueueState) {
              win.appAPI.saveQueueState(parsed);
            }
          } catch (_) {}
        }
      }

      if (!parsed) {
        state.steps = [];
        state.activeId = null;
        state.remainingSeconds = 0;
        state.finishedIds = new Set();
        state.isPaused = false;
        saveState(true);
        return;
      }

      state.steps = Array.isArray(parsed.steps) ? parsed.steps.slice(0, MAX_STEPS) : [];
      state.activeId = parsed.activeId || (state.steps[0] ? state.steps[0].id : null);
      state.finishedIds = new Set(Array.isArray(parsed.finishedIds) ? parsed.finishedIds : []);

      const activeStep = getActiveStep();
      if (activeStep) {
        state.remainingSeconds = resolveRemainingSeconds(parsed.remainingSeconds, activeStep);
        state.isPaused =
          parsed.isPaused === true && state.remainingSeconds < activeStep.duration * 60;
      } else if (state.steps.length > 0) {
        state.activeId = state.steps[0].id;
        state.remainingSeconds = state.steps[0].duration * 60;
        state.isPaused = false;
      } else {
        state.remainingSeconds = 0;
        state.isPaused = false;
      }
    } catch (e) {
      console.error('Failed to load state', e);
      if (!hasUserMutated) {
        state.steps = [];
      }
    }
  }

  // Helper Functions
  function getActiveIndex() {
    return state.steps.findIndex((step) => step.id === state.activeId);
  }

  function getActiveStep() {
    const index = getActiveIndex();
    return index >= 0 ? state.steps[index] : null;
  }

  function isSessionFinished() {
    return state.steps.length > 0 && state.steps.every((s) => state.finishedIds.has(s.id));
  }

  function markCurrentFinished() {
    const currentStep = getActiveStep();
    if (currentStep) {
      state.finishedIds.add(currentStep.id);
      saveState(true);
    }
  }

  function makeId() {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  /**
   * @param {StepType | string} type
   * @param {string} label
   * @param {number} duration
   * @returns {Step}
   */
  function createStep(type, label, duration) {
    const safeType = type === 'break' ? 'break' : 'task';
    return {
      id: makeId(),
      type: safeType,
      label: label ? label.trim() : safeType === 'task' ? 'Task' : 'Break',
      duration: Math.max(1, Math.min(360, Math.round(Number(duration) || 1))),
    };
  }

  /** @param {number} seconds */
  function formatTime(seconds) {
    const mins = String(Math.floor(seconds / 60)).padStart(2, '0');
    const secs = String(seconds % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  }

  function updateSessionSummary() {
    if (!totalDurationEl || !endTimeEl) return;
    const totalMinutes = state.steps.reduce((sum, step) => sum + step.duration, 0);
    const totalText = `Total: ${totalMinutes} min`;
    if (totalText !== lastRenderedTotalText) {
      totalDurationEl.textContent = totalText;
      lastRenderedTotalText = totalText;
    }

    let nextEndText = 'Ends at --';
    if (state.steps.length) {
      let remainingTotalSeconds = 0;
      for (const step of state.steps) {
        if (step.id === state.activeId) {
          if (!state.finishedIds.has(step.id)) {
            remainingTotalSeconds += Math.max(0, state.remainingSeconds);
          }
        } else if (!state.finishedIds.has(step.id)) {
          remainingTotalSeconds += step.duration * 60;
        }
      }

      if (remainingTotalSeconds <= 0) {
        nextEndText = 'Ends at Done';
      } else {
        const endTime = new Date(Date.now() + remainingTotalSeconds * 1000);
        const hours = endTime.getHours() % 12 || 12;
        const mins = String(endTime.getMinutes()).padStart(2, '0');
        const meridiem = endTime.getHours() >= 12 ? 'PM' : 'AM';
        nextEndText = `Ends at ${hours}:${mins} ${meridiem}`;
      }
    }

    if (nextEndText !== lastRenderedEndText) {
      endTimeEl.textContent = nextEndText;
      lastRenderedEndText = nextEndText;
    }
  }

  function updateQueueLimitControls() {
    const atStepLimit = state.steps.length >= MAX_STEPS;
    if (openAddBlockBtn) {
      openAddBlockBtn.disabled = atStepLimit;
      openAddBlockBtn.title = atStepLimit
        ? `Maximum of ${MAX_STEPS} queue blocks reached`
        : 'Add a new task or break block';
    }
    const emptyBtn = /** @type {HTMLButtonElement | null} */ (
      document.getElementById('empty-add-block-btn')
    );
    if (emptyBtn) {
      emptyBtn.disabled = atStepLimit;
    }

    if (savePresetBtn) {
      const noBlocks = state.steps.length === 0;
      const atPresetLimit = state.presets.length >= MAX_PRESETS;
      savePresetBtn.disabled = noBlocks || atPresetLimit;
      if (atPresetLimit) {
        savePresetBtn.title = `Maximum of ${MAX_PRESETS} saved presets reached`;
      } else if (noBlocks) {
        savePresetBtn.title = 'Add blocks to your queue first to save a preset';
      } else {
        savePresetBtn.title = 'Save current session queue as a preset';
      }
    }
  }

  /**
   * Lightweight in-place update of `.current` and `.finished` classes without rebuilding queue DOM nodes.
   */
  function syncQueueSelection() {
    if (!queueEl) return;
    const items = queueEl.querySelectorAll('.queue-item');
    if (items.length !== state.steps.length) {
      renderQueue();
      return;
    }
    items.forEach((node) => {
      const item = /** @type {HTMLElement} */ (node);
      const id = item.dataset.id;
      if (!id) return;
      const isActive = id === state.activeId;
      const isFinished = state.finishedIds.has(id) && !isActive;
      item.classList.toggle('current', isActive);
      item.classList.toggle('finished', isFinished);
      item.setAttribute('aria-current', isActive ? 'true' : 'false');
    });
    updateQueueLimitControls();
    updateSessionSummary();
  }

  // Queue Rendering (Fragment + Delegated Events)
  function renderQueue() {
    if (!queueEl || !queueCountBadge) return;
    queueCountBadge.textContent = String(state.steps.length);
    updateQueueLimitControls();
    updateSessionSummary();

    if (!state.steps.length) {
      queueEl.innerHTML = `
        <div class="empty-queue-container">
          <div class="empty-queue-icon" aria-hidden="true">✨</div>
          <p class="empty-queue-title">Your queue is empty</p>
          <p class="empty-queue-subtitle">Build your custom routine with focus intervals and recharge breaks.</p>
          <button id="empty-add-block-btn" type="button" class="primary-btn empty-queue-action-btn">+ Add first block</button>
        </div>
      `;
      updateQueueLimitControls();
      return;
    }

    const fragment = document.createDocumentFragment();
    state.steps.forEach((step, index) => {
      const isActive = step.id === state.activeId;
      const isFinished = state.finishedIds.has(step.id) && !isActive;
      const itemClasses = ['queue-item', step.type];
      if (isActive) itemClasses.push('current');
      if (isFinished) itemClasses.push('finished');

      const item = document.createElement('article');
      item.className = itemClasses.join(' ');
      item.draggable = true;
      item.tabIndex = 0;
      item.setAttribute('role', 'listitem');
      item.setAttribute('aria-current', isActive ? 'true' : 'false');
      item.setAttribute(
        'aria-label',
        `${step.type === 'task' ? 'Task' : 'Break'}: ${step.label}, ${step.duration} minutes. Press Enter to select, Alt+Up or Alt+Down to reorder.`
      );
      item.dataset.id = step.id;

      const safeLabel = escapeHtml(step.label);
      const safeId = escapeHtml(step.id);

      item.innerHTML = `
        <svg class="drag-handle" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="9" cy="6" r="1.75"></circle>
          <circle cx="15" cy="6" r="1.75"></circle>
          <circle cx="9" cy="12" r="1.75"></circle>
          <circle cx="15" cy="12" r="1.75"></circle>
          <circle cx="9" cy="18" r="1.75"></circle>
          <circle cx="15" cy="18" r="1.75"></circle>
        </svg>
        <div class="queue-badge">${step.type === 'task' ? 'Task' : 'Break'}</div>
        <div class="queue-item-info">
          <span class="queue-item-name">${safeLabel}</span>
          <span class="queue-item-meta">${step.duration} min</span>
        </div>
        <div class="queue-item-actions">
          <button type="button" class="item-action-btn edit-btn" data-action="edit" data-id="${safeId}" aria-label="Edit ${safeLabel}" title="Edit block">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9"></path>
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
            </svg>
          </button>
          <button type="button" class="item-action-btn delete-btn" data-action="delete" data-id="${safeId}" aria-label="Delete ${safeLabel}" title="Delete block">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            </svg>
          </button>
        </div>
        <span class="queue-order">#${index + 1}</span>
      `;

      fragment.appendChild(item);
    });

    queueEl.replaceChildren(fragment);
  }

  function clearDropIndicators() {
    if (!queueEl) return;
    queueEl.querySelectorAll('.drag-over-top, .drag-over-bottom').forEach((el) => {
      el.classList.remove('drag-over-top', 'drag-over-bottom');
    });
  }

  /**
   * @param {string} draggedId
   * @param {string} targetId
   * @param {'top' | 'bottom'} position
   */
  function reorderStepsAt(draggedId, targetId, position) {
    const draggedIndex = state.steps.findIndex((step) => step.id === draggedId);
    const targetIndex = state.steps.findIndex((step) => step.id === targetId);
    if (draggedIndex < 0 || targetIndex < 0) return;

    let insertIndex = position === 'bottom' ? targetIndex + 1 : targetIndex;
    const [movedStep] = state.steps.splice(draggedIndex, 1);
    if (draggedIndex < insertIndex) {
      insertIndex -= 1;
    }
    state.steps.splice(insertIndex, 0, movedStep);

    if (state.finishedIds.has(movedStep.id)) {
      state.finishedIds.delete(movedStep.id);
    }
  }

  /**
   * Moves a block by delta (-1 up, +1 down) for keyboard reordering and preserves focus.
   * @param {string} id
   * @param {-1 | 1} delta
   */
  function moveStepByOffset(id, delta) {
    const index = state.steps.findIndex((s) => s.id === id);
    const targetIndex = index + delta;
    if (index < 0 || targetIndex < 0 || targetIndex >= state.steps.length) return;

    markMutated();
    const [moved] = state.steps.splice(index, 1);
    state.steps.splice(targetIndex, 0, moved);
    state.finishedIds.delete(moved.id);
    renderQueue();
    saveState(true);

    const movedEl = /** @type {HTMLElement | null} */ (
      queueEl?.querySelector(`.queue-item[data-id="${CSS.escape(id)}"]`)
    );
    if (movedEl) movedEl.focus();
  }

  // Delegated Queue Events (bound once)
  queueEl.addEventListener('click', (e) => {
    const target = /** @type {HTMLElement} */ (e.target);
    if (target.closest('#empty-add-block-btn')) {
      if (win.PomomoAddBlock) win.PomomoAddBlock.open();
      return;
    }

    const actionBtn = /** @type {HTMLElement | null} */ (target.closest('.item-action-btn'));
    if (actionBtn) {
      e.stopPropagation();
      const id = actionBtn.dataset.id;
      const action = actionBtn.dataset.action;
      if (!id) return;
      if (action === 'delete') {
        deleteBlock(id);
      } else if (action === 'edit') {
        openEditModal(id);
      }
      return;
    }

    const item = /** @type {HTMLElement | null} */ (target.closest('.queue-item'));
    if (item && item.dataset.id && state.activeId !== item.dataset.id) {
      selectActiveBlock(item.dataset.id);
    }
  });

  queueEl.addEventListener('keydown', (e) => {
    const target = /** @type {HTMLElement} */ (e.target);
    const item = /** @type {HTMLElement | null} */ (target.closest('.queue-item'));
    if (!item || !item.dataset.id) return;
    const id = item.dataset.id;

    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      moveStepByOffset(id, e.key === 'ArrowUp' ? -1 : 1);
      return;
    }

    if (target === item && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      if (state.activeId !== id) {
        selectActiveBlock(id);
      }
    }
  });

  queueEl.addEventListener('dragstart', (event) => {
    const item = /** @type {HTMLElement | null} */ (
      /** @type {HTMLElement} */ (event.target).closest('.queue-item')
    );
    if (!item || !item.dataset.id || !event.dataTransfer) return;
    draggedStepId = item.dataset.id;
    dropPlacement = null;
    event.dataTransfer.setData('text/plain', draggedStepId);
    event.dataTransfer.effectAllowed = 'move';
    item.classList.add('dragging');
  });

  queueEl.addEventListener('dragend', () => {
    draggedStepId = null;
    dropPlacement = null;
    queueEl.querySelectorAll('.queue-item.dragging').forEach((el) => el.classList.remove('dragging'));
    clearDropIndicators();
  });

  queueEl.addEventListener('dragover', (event) => {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    const targetItem = /** @type {HTMLElement | null} */ (
      /** @type {HTMLElement} */ (event.target).closest('.queue-item')
    );
    if (!targetItem || !targetItem.dataset.id || targetItem.dataset.id === draggedStepId) {
      if (dropPlacement) {
        clearDropIndicators();
        dropPlacement = null;
      }
      return;
    }

    const rect = targetItem.getBoundingClientRect();
    const pos = event.clientY >= rect.top + rect.height / 2 ? 'bottom' : 'top';
    if (
      dropPlacement &&
      dropPlacement.targetId === targetItem.dataset.id &&
      dropPlacement.position === pos
    ) {
      return;
    }

    clearDropIndicators();
    dropPlacement = { targetId: targetItem.dataset.id, position: pos };
    targetItem.classList.add(pos === 'bottom' ? 'drag-over-bottom' : 'drag-over-top');
  });

  queueEl.addEventListener('dragleave', (event) => {
    const related = /** @type {Node | null} */ (event.relatedTarget);
    if (!related || !queueEl.contains(related)) {
      clearDropIndicators();
      dropPlacement = null;
    }
  });

  queueEl.addEventListener('drop', (event) => {
    event.preventDefault();
    const draggedId =
      draggedStepId || (event.dataTransfer ? event.dataTransfer.getData('text/plain') : '');
    const targetItem = /** @type {HTMLElement | null} */ (
      /** @type {HTMLElement} */ (event.target).closest('.queue-item')
    );
    const targetId = dropPlacement?.targetId || targetItem?.dataset.id || null;
    const position = dropPlacement?.position || 'top';

    clearDropIndicators();
    dropPlacement = null;
    draggedStepId = null;

    if (draggedId && targetId && draggedId !== targetId) {
      markMutated();
      reorderStepsAt(draggedId, targetId, position);
      renderQueue();
      saveState(true);
    }
  });

  /** @param {string} id */
  function selectActiveBlock(id) {
    markMutated();
    bumpSessionVersion();
    state.activeId = id;
    state.finishedIds.delete(id);
    const activeStep = getActiveStep();
    if (activeStep) {
      state.remainingSeconds = activeStep.duration * 60;
    }
    if (state.timerId !== null) {
      state.targetEndTime = Date.now() + state.remainingSeconds * 1000;
      state.lastTickAt = Date.now();
    } else {
      state.isPaused = false;
    }
    sessionCompletedBanner?.classList.add('hidden');
    updateTimerView();
    updatePlayPauseButton();
    syncQueueSelection();
    saveState(true);
  }

  /** @param {string} id */
  function deleteBlock(id) {
    const index = state.steps.findIndex((s) => s.id === id);
    if (index < 0) return;

    markMutated();
    const wasActive = state.activeId === id;
    state.steps.splice(index, 1);
    state.finishedIds.delete(id);

    if (wasActive) {
      bumpSessionVersion();
      if (state.steps.length > 0) {
        const nextIndex = Math.min(index, state.steps.length - 1);
        state.activeId = state.steps[nextIndex].id;
        state.remainingSeconds = state.steps[nextIndex].duration * 60;
        if (state.timerId !== null) {
          state.targetEndTime = Date.now() + state.remainingSeconds * 1000;
          state.lastTickAt = Date.now();
        } else {
          state.isPaused = false;
        }
      } else {
        state.activeId = null;
        state.remainingSeconds = 0;
        if (state.timerId !== null) {
          clearInterval(state.timerId);
          state.timerId = null;
        }
        state.lastTickAt = null;
        state.isPaused = false;
      }
      updatePlayPauseButton();
    }

    updateTimerView();
    renderQueue();
    saveState(true);
  }

  // Inline Edit Block Modal Helpers
  /** @param {string} msg */
  function setEditValidationHint(msg) {
    if (!editBlockErrorEl) return;
    if (msg) {
      editBlockErrorEl.textContent = msg;
      editBlockErrorEl.classList.remove('hidden');
    } else {
      editBlockErrorEl.textContent = '';
      editBlockErrorEl.classList.add('hidden');
    }
  }

  function syncEditDurationChips() {
    if (!editDurationPresetsEl || !editBlockMinutes) return;
    const current = Math.round(Number(editBlockMinutes.value));
    editDurationPresetsEl.querySelectorAll('.duration-chip').forEach((chip) => {
      const mins = Number(/** @type {HTMLElement} */ (chip).dataset.minutes);
      chip.classList.toggle('active', mins === current);
    });
  }

  function validateEditDurationInput() {
    if (!editBlockMinutes) return;
    const raw = editBlockMinutes.value.trim();
    if (!raw) {
      setEditValidationHint('');
      return;
    }
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 1 || num > 360) {
      setEditValidationHint('Duration must be between 1 and 360 minutes.');
    } else if (!Number.isInteger(num)) {
      setEditValidationHint('Fractional minutes will be rounded to the nearest whole minute.');
    } else {
      setEditValidationHint('');
    }
  }

  /** @param {string} id */
  function openEditModal(id) {
    const step = state.steps.find((s) => s.id === id);
    if (!step || !editBlockModal || !editBlockName || !editBlockMinutes) return;

    state.editingBlockId = id;
    editBlockName.value = step.label;
    editBlockMinutes.value = String(step.duration);
    setEditValidationHint('');
    syncEditDurationChips();

    if (win.PomomoModal) {
      win.PomomoModal.open(editBlockModal, editBlockName);
    } else {
      editBlockModal.classList.remove('hidden');
      editBlockName.focus();
    }
  }

  function closeEditModal() {
    state.editingBlockId = null;
    setEditValidationHint('');
    if (win.PomomoModal) {
      win.PomomoModal.close(editBlockModal);
    } else if (editBlockModal) {
      editBlockModal.classList.add('hidden');
    }
  }

  function handleSaveEdit() {
    if (!state.editingBlockId || !editBlockName || !editBlockMinutes) return;
    const step = state.steps.find((s) => s.id === state.editingBlockId);
    if (step) {
      markMutated();
      step.label = editBlockName.value.trim() || (step.type === 'task' ? 'Task' : 'Break');
      const rawStr = editBlockMinutes.value.trim();
      const parsed = rawStr === '' ? NaN : Number(rawStr);
      const newDuration = Number.isFinite(parsed)
        ? Math.max(1, Math.min(360, Math.round(parsed)))
        : step.duration;
      step.duration = newDuration;

      if (state.activeId === step.id) {
        const maxSeconds = newDuration * 60;
        if (state.timerId === null) {
          state.remainingSeconds = maxSeconds;
        } else if (state.remainingSeconds > maxSeconds) {
          state.remainingSeconds = maxSeconds;
          state.targetEndTime = Date.now() + state.remainingSeconds * 1000;
          state.lastTickAt = Date.now();
        }
      }

      lastRenderedStepKey = '';
      updateTimerView();
      renderQueue();
      saveState(true);
    }
    closeEditModal();
  }

  editBlockMinutes.addEventListener('input', () => {
    validateEditDurationInput();
    syncEditDurationChips();
  });

  if (editDurationPresetsEl) {
    editDurationPresetsEl.addEventListener('click', (e) => {
      const btn = /** @type {HTMLElement | null} */ (
        /** @type {HTMLElement} */ (e.target).closest('.duration-chip')
      );
      if (!btn || !btn.dataset.minutes) return;
      editBlockMinutes.value = btn.dataset.minutes;
      setEditValidationHint('');
      syncEditDurationChips();
    });
  }

  saveEditBtn.addEventListener('click', handleSaveEdit);
  cancelEditBtn.addEventListener('click', closeEditModal);
  closeEditBtn.addEventListener('click', closeEditModal);
  editBlockModal.addEventListener('click', (e) => {
    if (e.target === editBlockModal) {
      closeEditModal();
    }
  });
  editBlockModal.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      handleSaveEdit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeEditModal();
    }
  });

  // Confirm Modal Handlers
  closeConfirmBtn.addEventListener('click', closeConfirmModal);
  cancelConfirmBtn.addEventListener('click', closeConfirmModal);
  okConfirmBtn.addEventListener('click', () => {
    const action = pendingConfirmAction;
    closeConfirmModal();
    if (typeof action === 'function') {
      action();
    }
  });
  confirmModal.addEventListener('click', (e) => {
    if (e.target === confirmModal) {
      closeConfirmModal();
    }
  });
  confirmModal.addEventListener('keydown', (e) => {
    if (
      e.key === 'Enter' &&
      document.activeElement !== cancelConfirmBtn &&
      document.activeElement !== closeConfirmBtn
    ) {
      e.preventDefault();
      okConfirmBtn.click();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeConfirmModal();
    }
  });

  // Timer & Countdown Management (Drift-Free Timestamps + 1Hz DOM Updates + Sleep Gap Guard)
  function updatePlayPauseButton() {
    if (!playPauseBtn) return;
    const isRunning = state.timerId !== null && !state.isPaused;
    const isPausedState = state.isPaused && Boolean(state.activeId) && state.remainingSeconds > 0;

    if (isRunning) {
      playPauseBtn.textContent = 'Pause';
      playPauseBtn.classList.add('pause-mode');
    } else if (isPausedState) {
      playPauseBtn.textContent = 'Resume';
      playPauseBtn.classList.remove('pause-mode');
    } else {
      playPauseBtn.textContent = 'Start';
      playPauseBtn.classList.remove('pause-mode');
    }

    if (timerCardEl) {
      timerCardEl.classList.toggle('is-running', isRunning);
      timerCardEl.classList.toggle('is-paused', isPausedState);
    }
  }

  function pauseRunningTimer() {
    if (state.timerId !== null) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
    state.isPaused = true;
    state.lastTickAt = null;
    updatePlayPauseButton();
    updateTimerView();
    saveState(true);
  }

  function startTimer() {
    if (state.timerId !== null) {
      clearInterval(state.timerId);
    }
    state.isPaused = false;
    const startNow = Date.now();
    state.targetEndTime = startNow + state.remainingSeconds * 1000;
    state.lastTickAt = startNow;
    lastRenderedSecond = state.remainingSeconds;

    state.timerId = win.setInterval(() => {
      if (state.isPaused || state.targetEndTime === null) {
        return;
      }

      const now = Date.now();

      // OS sleep/suspend protection: pause at pre-sleep remainingSeconds instead of expiring during sleep
      if (state.lastTickAt !== null && now - state.lastTickAt > SLEEP_GAP_THRESHOLD_MS) {
        pauseRunningTimer();
        syncQueueSelection();
        return;
      }
      state.lastTickAt = now;

      const secondsLeft = Math.max(0, Math.ceil((state.targetEndTime - now) / 1000));
      if (secondsLeft <= 0) {
        state.remainingSeconds = 0;
        handleTimerExpired();
        return;
      }

      // Only update DOM and persist when the displayed second actually changes (1Hz)
      if (secondsLeft !== lastRenderedSecond) {
        state.remainingSeconds = secondsLeft;
        lastRenderedSecond = secondsLeft;
        updateTimerView();
        saveState(false);
      }
    }, 250);

    updatePlayPauseButton();
    updateTimerView();
  }

  function togglePlayPause() {
    if (!state.steps.length) {
      if (win.PomomoAddBlock) win.PomomoAddBlock.open();
      return;
    }

    markMutated();
    if (state.timerId !== null && !state.isPaused) {
      pauseRunningTimer();
    } else if (isSessionFinished()) {
      startSession();
    } else {
      sessionCompletedBanner?.classList.add('hidden');
      if (!state.activeId) {
        state.activeId = state.steps[0].id;
        state.remainingSeconds = state.steps[0].duration * 60;
      } else if (state.remainingSeconds <= 0) {
        const activeStep = getActiveStep() || state.steps[0];
        state.remainingSeconds = activeStep.duration * 60;
      }
      if (state.activeId) {
        state.finishedIds.delete(state.activeId);
      }
      state.isPaused = false;
      startTimer();
      syncQueueSelection();
      saveState(true);
    }
  }

  function startSession() {
    if (!state.steps.length) {
      return;
    }

    markMutated();
    bumpSessionVersion();
    sessionCompletedBanner?.classList.add('hidden');
    if (state.timerId !== null) {
      clearInterval(state.timerId);
    }
    state.finishedIds.clear();
    state.activeId = state.steps[0].id;
    state.isPaused = false;
    state.remainingSeconds = state.steps[0].duration * 60;
    lastRenderedStepKey = '';
    updateTimerView();
    syncQueueSelection();
    startTimer();
    saveState(true);
  }

  async function handleTimerExpired() {
    const versionAtExpire = sessionVersion;
    if (state.timerId !== null) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
    state.lastTickAt = null;

    markCurrentFinished();
    const finishedStep = getActiveStep();
    const currentIndex = getActiveIndex();
    const isLastBlock = currentIndex >= state.steps.length - 1;

    const settings = (await win.appAPI.getSettings()) || {};

    // Guard against user clicking Skip/Reset/Clear while awaiting settings
    if (versionAtExpire !== sessionVersion) {
      return;
    }

    if (finishedStep) {
      playFinishSound(settings);

      if (settings.nativeNotification !== false) {
        win.appAPI.showNativeNotification({
          title: finishedStep.type === 'task' ? 'Task Complete!' : 'Break Complete!',
          body: `"${finishedStep.label}" has finished.`,
        });
      }

      win.appAPI.openTimerNotification({
        type: finishedStep.type,
        label: finishedStep.label,
      });
    }

    if (isLastBlock) {
      handleSessionCompleted();
      return;
    }

    const autoStart = Boolean(settings && settings.autoStartTask);
    advanceToNextBlock(!autoStart);
  }

  function handleSessionCompleted() {
    if (state.timerId !== null) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
    state.lastTickAt = null;
    state.isPaused = false;
    state.remainingSeconds = 0;
    updatePlayPauseButton();

    const focusMinutes = state.steps
      .filter((s) => s.type === 'task')
      .reduce((sum, s) => sum + s.duration, 0);

    if (completedStatsText) {
      completedStatsText.textContent = `All ${state.steps.length} blocks finished (${focusMinutes}m focused). Outstanding work!`;
    }
    sessionCompletedBanner?.classList.remove('hidden');

    updateTimerView();
    syncQueueSelection();
    saveState(true);
  }

  function advanceToNextBlock(startPaused = false) {
    if (!state.steps.length) {
      return;
    }

    const currentIndex = getActiveIndex();
    const nextIndex = currentIndex < 0 ? 0 : currentIndex + 1;
    if (nextIndex >= state.steps.length) {
      handleSessionCompleted();
      return;
    }

    state.activeId = state.steps[nextIndex].id;
    state.finishedIds.delete(state.activeId);
    state.remainingSeconds = state.steps[nextIndex].duration * 60;
    state.isPaused = startPaused;

    updateTimerView();
    syncQueueSelection();
    updatePlayPauseButton();
    saveState(true);

    if (!state.isPaused) {
      startTimer();
    }
  }

  function skipCurrentBlock() {
    if (!state.steps.length || !state.activeId) {
      return;
    }
    markMutated();
    bumpSessionVersion();
    markCurrentFinished();

    const currentIndex = getActiveIndex();
    if (currentIndex >= state.steps.length - 1) {
      handleSessionCompleted();
    } else {
      advanceToNextBlock(false);
    }
  }

  function resetSession() {
    markMutated();
    bumpSessionVersion();
    if (state.timerId !== null) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
    state.lastTickAt = null;
    state.isPaused = false;
    sessionCompletedBanner?.classList.add('hidden');

    const activeStep = getActiveStep();
    if (activeStep) {
      state.finishedIds.delete(activeStep.id);
      state.remainingSeconds = activeStep.duration * 60;
    } else if (state.steps.length) {
      state.activeId = state.steps[0].id;
      state.finishedIds.delete(state.activeId);
      state.remainingSeconds = state.steps[0].duration * 60;
    } else {
      state.activeId = null;
      state.remainingSeconds = 0;
    }

    updateTimerView();
    syncQueueSelection();
    updatePlayPauseButton();
    saveState(true);
  }

  function updateTimerView() {
    if (!currentStepEl || !timeDisplayEl || !stepBadgeEl || !progressRingBar) return;
    const activeStep = getActiveStep();

    if (!state.steps.length || !activeStep) {
      if (lastRenderedStepKey !== '__idle__') {
        currentStepEl.textContent = 'No session active';
        timeDisplayEl.textContent = '00:00';
        stepBadgeEl.textContent = 'Ready';
        stepBadgeEl.className = 'step-badge';
        progressRingBar.style.strokeDashoffset = '0';
        progressRingBar.className.baseVal = 'progress-ring-bar';
        lastRenderedStepKey = '__idle__';
        lastRenderedSecond = -1;
      }
      if (lastRenderedTitle !== 'Pomomo') {
        document.title = 'Pomomo';
        lastRenderedTitle = 'Pomomo';
      }
      updateSessionSummary();
      return;
    }

    const isBreak = activeStep.type === 'break';
    const stepKey = `${activeStep.id}:${activeStep.type}:${activeStep.label}:${activeStep.duration}`;
    if (stepKey !== lastRenderedStepKey) {
      currentStepEl.textContent = activeStep.label;
      stepBadgeEl.textContent = isBreak ? 'Break' : 'Focus';
      stepBadgeEl.className = `step-badge ${isBreak ? 'break-mode' : ''}`;
      progressRingBar.className.baseVal = `progress-ring-bar ${isBreak ? 'break-mode' : ''}`;
      lastRenderedStepKey = stepKey;
    }

    const timeStr = formatTime(state.remainingSeconds);
    if (timeDisplayEl.textContent !== timeStr) {
      timeDisplayEl.textContent = timeStr;
    }

    const totalSeconds = activeStep.duration * 60;
    if (totalSeconds > 0) {
      const fraction = Math.max(0, Math.min(1, state.remainingSeconds / totalSeconds));
      const offset = CIRCUMFERENCE * (1 - fraction);
      progressRingBar.style.strokeDashoffset = String(Math.max(0, Math.min(CIRCUMFERENCE, offset)));
    } else {
      progressRingBar.style.strokeDashoffset = '0';
    }

    const isRunningOrPaused =
      (state.timerId !== null && !state.isPaused) ||
      (state.isPaused && state.remainingSeconds > 0 && state.remainingSeconds < totalSeconds);
    const nextTitle = isRunningOrPaused
      ? `${timeStr} • ${isBreak ? 'Break' : 'Focus'} — Pomomo`
      : 'Pomomo';
    if (nextTitle !== lastRenderedTitle) {
      document.title = nextTitle;
      lastRenderedTitle = nextTitle;
    }

    updateSessionSummary();
  }

  // Custom User Presets
  function getCustomPresets() {
    return state.presets;
  }

  /** @param {Preset[]} presets */
  function saveCustomPresets(presets) {
    try {
      markPresetsMutated();
      state.presets = presets.slice(0, MAX_PRESETS);
      if (win.appAPI && win.appAPI.savePresets) {
        win.appAPI.savePresets(state.presets);
      }
      localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(state.presets));
    } catch (e) {
      console.error('Failed to save custom presets', e);
    }
  }

  async function loadSavedPresets() {
    try {
      let presets = null;
      if (win.appAPI && win.appAPI.getPresets) {
        presets = await win.appAPI.getPresets();
      }
      if (hasPresetsMutated) {
        return;
      }
      if (!presets || !presets.length) {
        const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length) {
              presets = parsed;
              if (win.appAPI && win.appAPI.savePresets) {
                win.appAPI.savePresets(presets);
              }
            }
          } catch (_) {}
        }
      }
      state.presets = Array.isArray(presets) ? presets.slice(0, MAX_PRESETS) : [];
    } catch (_) {
      if (!hasPresetsMutated) {
        state.presets = [];
      }
    }
  }

  function renderPresets() {
    if (!presetsChipsEl) return;
    const presets = getCustomPresets();
    updateQueueLimitControls();

    if (!presets.length) {
      presetsChipsEl.innerHTML =
        '<span class="presets-empty-hint">No saved presets yet. Add blocks to your queue and click "Save Current Session as Preset"!</span>';
      return;
    }

    const fragment = document.createDocumentFragment();
    presets.forEach((preset) => {
      const chip = document.createElement('div');
      chip.className = 'preset-chip';
      const safeName = escapeHtml(preset.name);
      const safeId = escapeHtml(preset.id);

      chip.innerHTML = `
        <button type="button" class="preset-chip-load" data-action="load-preset" data-id="${safeId}" title="Click to load (${preset.steps.length} blocks)">
          <span class="preset-chip-name">${safeName}</span>
          <span class="preset-chip-count">(${preset.steps.length})</span>
        </button>
        <button type="button" class="preset-chip-del" data-action="delete-preset" data-id="${safeId}" aria-label="Delete preset ${safeName}" title="Delete preset">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      `;

      fragment.appendChild(chip);
    });

    presetsChipsEl.replaceChildren(fragment);
  }

  // Delegated Preset Click Handler (bound once)
  presetsChipsEl.addEventListener('click', (e) => {
    const btn = /** @type {HTMLElement | null} */ (
      /** @type {HTMLElement} */ (e.target).closest('button[data-action]')
    );
    if (!btn || !btn.dataset.id) return;
    const id = btn.dataset.id;
    const action = btn.dataset.action;

    if (action === 'delete-preset') {
      deletePreset(id);
    } else if (action === 'load-preset') {
      const preset = state.presets.find((p) => p.id === id);
      if (preset) applyCustomPreset(preset);
    }
  });

  /** @param {Preset} preset */
  function applyCustomPreset(preset) {
    if (!preset || !preset.steps || !preset.steps.length) return;

    markMutated();
    bumpSessionVersion();
    state.steps = preset.steps
      .slice(0, MAX_STEPS)
      .map((s) => createStep(s.type, s.label, s.duration));
    state.finishedIds.clear();
    state.activeId = state.steps[0].id;
    state.remainingSeconds = state.steps[0].duration * 60;
    if (state.timerId !== null) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
    state.lastTickAt = null;
    state.isPaused = false;
    updatePlayPauseButton();
    sessionCompletedBanner?.classList.add('hidden');
    presetsPanel?.classList.add('hidden');
    presetsToggleBtn?.classList.remove('active');
    presetsToggleBtn?.setAttribute('aria-expanded', 'false');

    lastRenderedStepKey = '';
    updateTimerView();
    renderQueue();
    saveState(true);
  }

  /** @param {string} presetId */
  function deletePreset(presetId) {
    const presets = getCustomPresets().filter((p) => p.id !== presetId);
    saveCustomPresets(presets);
    renderPresets();
  }

  // Event Listeners for UI Actions
  playPauseBtn.addEventListener('click', togglePlayPause);
  resetBtn.addEventListener('click', resetSession);
  skipBtn.addEventListener('click', skipCurrentBlock);

  clearQueueBtn.addEventListener('click', () => {
    if (!state.steps.length) return;
    openConfirmModal({
      title: 'Clear session queue?',
      message: `This will remove all ${state.steps.length} block${state.steps.length === 1 ? '' : 's'} from your queue and stop the timer.`,
      confirmLabel: 'Clear Queue',
      onConfirm: () => {
        markMutated();
        bumpSessionVersion();
        if (state.timerId !== null) {
          clearInterval(state.timerId);
          state.timerId = null;
        }
        state.lastTickAt = null;
        state.isPaused = false;
        state.steps = [];
        state.finishedIds.clear();
        state.activeId = null;
        state.remainingSeconds = 0;
        sessionCompletedBanner?.classList.add('hidden');
        updatePlayPauseButton();
        updateTimerView();
        renderQueue();
        saveState(true);
      },
    });
  });

  // Presets Panel Interactions
  presetsToggleBtn.addEventListener('click', () => {
    const isHidden = presetsPanel.classList.toggle('hidden');
    presetsToggleBtn.classList.toggle('active', !isHidden);
    presetsToggleBtn.setAttribute('aria-expanded', String(!isHidden));
    savePresetForm.classList.add('hidden');
    renderPresets();
  });

  savePresetBtn.addEventListener('click', () => {
    if (!state.steps.length || state.presets.length >= MAX_PRESETS) return;
    savePresetForm.classList.remove('hidden');
    presetNameInput.value = `Session (${state.steps.length} blocks)`;
    presetNameInput.focus();
    presetNameInput.select();
  });

  cancelPresetSaveBtn.addEventListener('click', () => {
    savePresetForm.classList.add('hidden');
  });

  function handleConfirmSavePreset() {
    if (!presetNameInput || !savePresetForm) return;
    if (!state.steps.length || state.presets.length >= MAX_PRESETS) return;
    const name = presetNameInput.value.trim() || `Session (${state.steps.length} blocks)`;
    /** @type {Preset} */
    const newPreset = {
      id: makeId(),
      name,
      steps: state.steps.map((s) => ({
        id: s.id,
        type: s.type,
        label: s.label,
        duration: s.duration,
      })),
    };

    const presets = [...getCustomPresets(), newPreset];
    saveCustomPresets(presets);
    savePresetForm.classList.add('hidden');
    renderPresets();
  }

  confirmPresetSaveBtn.addEventListener('click', handleConfirmSavePreset);

  presetNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleConfirmSavePreset();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      savePresetForm.classList.add('hidden');
    }
  });

  toggleQueueBtn.addEventListener('click', () => {
    const queueCard = document.querySelector('.queue-card');
    if (!queueCard) return;
    const collapsed = queueCard.classList.toggle('collapsed');
    toggleQueueBtn.textContent = collapsed ? 'Show' : 'Hide';
    toggleQueueBtn.setAttribute('aria-expanded', String(!collapsed));
  });

  repeatSessionBtn.addEventListener('click', () => {
    startSession();
  });

  dismissCompletedBtn.addEventListener('click', () => {
    sessionCompletedBanner.classList.add('hidden');
  });

  openAddBlockBtn.addEventListener('click', () => {
    if (state.steps.length >= MAX_STEPS) return;
    if (win.PomomoAddBlock) win.PomomoAddBlock.open();
  });

  // Window Titlebar Controls
  minimizeBtn.addEventListener('click', () => {
    win.appAPI.minimizeWindow();
  });

  pinBtn.addEventListener('click', async () => {
    const isPinned = await win.appAPI.togglePinWindow();
    pinBtn.classList.toggle('active', Boolean(isPinned));
    pinBtn.setAttribute('aria-pressed', String(Boolean(isPinned)));
  });

  settingsBtn.addEventListener('click', () => {
    if (win.PomomoSettings) win.PomomoSettings.open();
  });

  closeWindowBtn.addEventListener('click', async () => {
    if (win.PomomoSettings && win.PomomoSettings.flushPendingUpdates) {
      win.PomomoSettings.flushPendingUpdates();
    }
    await flushDiskSave();
    win.appAPI.closeWindow();
  });

  win.addEventListener('beforeunload', () => {
    if (state.timerId !== null) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
    if (win.PomomoSettings && win.PomomoSettings.flushPendingUpdates) {
      win.PomomoSettings.flushPendingUpdates();
    }
    flushDiskSave();
  });

  // In-App Block Added Event
  win.addEventListener('pomomo:block-added', (event) => {
    const block = /** @type {CustomEvent<{ type: StepType, label: string, duration: number }>} */ (
      event
    ).detail;
    if (!block || state.steps.length >= MAX_STEPS) return;
    markMutated();
    const newStep = createStep(block.type, block.label, block.duration);
    state.steps.push(newStep);
    if (!state.activeId) {
      state.activeId = newStep.id;
      state.remainingSeconds = newStep.duration * 60;
      state.isPaused = false;
    }
    renderQueue();
    updateTimerView();
    updatePlayPauseButton();
    saveState(true);
  });

  // Global Keyboard Shortcuts (respecting modifiers, active buttons, & open modals)
  win.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!confirmModal.classList.contains('hidden')) {
        closeConfirmModal();
        return;
      }
      if (!editBlockModal.classList.contains('hidden')) {
        closeEditModal();
        return;
      }
      if (win.PomomoAddBlock && win.PomomoAddBlock.isOpen()) {
        win.PomomoAddBlock.close();
        return;
      }
      if (win.PomomoSettings && win.PomomoSettings.isOpen()) {
        win.PomomoSettings.close();
        return;
      }
      if (savePresetForm) savePresetForm.classList.add('hidden');
      if (presetsPanel && !presetsPanel.classList.contains('hidden')) {
        presetsPanel.classList.add('hidden');
        presetsToggleBtn.classList.remove('active');
        presetsToggleBtn.setAttribute('aria-expanded', 'false');
      }
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || isAnyModalOpen()) {
      return;
    }

    const activeEl = document.activeElement;
    if (
      activeEl &&
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeEl.tagName)
    ) {
      return;
    }

    if (e.code === 'Space') {
      if (
        activeEl &&
        activeEl.closest('button, a, [role="button"], .queue-item')
      ) {
        return;
      }
      e.preventDefault();
      togglePlayPause();
    } else if (e.code === 'KeyS') {
      e.preventDefault();
      skipCurrentBlock();
    } else if (e.code === 'KeyR') {
      e.preventDefault();
      resetSession();
    }
  });

  // Support the Maker Actions
  const supportCreatorBtn = document.getElementById('support-creator-btn');
  const footerSupportBtn = document.getElementById('footer-support-btn');

  function links() {
    return win.getCreatorLinks
      ? win.getCreatorLinks()
      : {
          kofi: 'https://ko-fi.com/yourname',
          patreon: 'https://patreon.com/yourname',
          website: 'https://github.com/yourname/pomomo',
        };
  }

  if (supportCreatorBtn) {
    supportCreatorBtn.addEventListener('click', () => {
      win.appAPI.openExternal(links().kofi);
    });
  }

  if (footerSupportBtn) {
    footerSupportBtn.addEventListener('click', () => {
      win.appAPI.openExternal(links().kofi);
    });
  }

  // Synchronous initial hydration from localStorage cache for 0ms first-frame render
  try {
    const cachedRaw = localStorage.getItem(STORAGE_KEY);
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw);
      if (cached && Array.isArray(cached.steps)) {
        state.steps = cached.steps.slice(0, MAX_STEPS);
        state.activeId = cached.activeId || (state.steps[0] ? state.steps[0].id : null);
        state.finishedIds = new Set(Array.isArray(cached.finishedIds) ? cached.finishedIds : []);
        const activeStep = getActiveStep();
        state.remainingSeconds = activeStep
          ? resolveRemainingSeconds(cached.remainingSeconds, activeStep)
          : 0;
        state.isPaused = Boolean(
          cached.isPaused === true &&
            activeStep &&
            state.remainingSeconds < activeStep.duration * 60
        );
      }
    }
    const cachedPresets = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (cachedPresets) {
      const parsed = JSON.parse(cachedPresets);
      if (Array.isArray(parsed)) state.presets = parsed.slice(0, MAX_PRESETS);
    }
  } catch (_) {}
  renderQueue();
  updateTimerView();
  updatePlayPauseButton();

  // Asynchronous authoritative sync with atomic Rust disk storage
  async function initApp() {
    await loadSavedState();
    await loadSavedPresets();
    try {
      const isPinned = await win.appAPI.getPinState();
      pinBtn?.classList.toggle('active', Boolean(isPinned));
      pinBtn?.setAttribute('aria-pressed', String(Boolean(isPinned)));
    } catch (_) {}
    lastRenderedStepKey = '';
    renderQueue();
    updateTimerView();
    updatePlayPauseButton();
  }

  initApp();
})();
