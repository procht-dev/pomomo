// @ts-check

(function () {
  /** @type {PomomoWindow} */
  const win = /** @type {PomomoWindow} */ (/** @type {unknown} */ (window));

  const addBlockModalEl = document.getElementById('add-block-modal');
  const blockTypeInputs = document.querySelectorAll('#add-block-modal input[name="block-type"]');
  const blockNameInputEl = /** @type {HTMLInputElement | null} */ (document.getElementById('block-name'));
  const blockMinutesInputEl = /** @type {HTMLInputElement | null} */ (document.getElementById('block-minutes'));
  const durationPresetsEl = document.getElementById('add-duration-presets');
  const errorEl = document.getElementById('add-block-error');
  const cancelBtnEl = document.getElementById('cancel-add-block-btn');
  const saveBtnEl = document.getElementById('save-block-btn');
  const closeBtnEl = document.getElementById('close-add-block-btn');

  if (
    !addBlockModalEl ||
    !blockNameInputEl ||
    !blockMinutesInputEl ||
    !cancelBtnEl ||
    !saveBtnEl ||
    !closeBtnEl
  ) {
    return;
  }

  const addBlockModal = addBlockModalEl;
  const blockNameEl = blockNameInputEl;
  const blockMinutesEl = blockMinutesInputEl;
  const cancelBtn = cancelBtnEl;
  const saveBtn = saveBtnEl;
  const closeBtn = closeBtnEl;

  /** @returns {StepType} */
  function getSelectedBlockType() {
    const selected = /** @type {HTMLInputElement | null} */ (
      addBlockModal.querySelector('input[name="block-type"]:checked')
    );
    return selected && selected.value === 'break' ? 'break' : 'task';
  }

  function isOpen() {
    return !addBlockModal.classList.contains('hidden');
  }

  /** @param {string} msg */
  function setValidationHint(msg) {
    if (!errorEl) return;
    if (msg) {
      errorEl.textContent = msg;
      errorEl.classList.remove('hidden');
    } else {
      errorEl.textContent = '';
      errorEl.classList.add('hidden');
    }
  }

  function syncDurationChips() {
    if (!durationPresetsEl) return;
    const current = Math.round(Number(blockMinutesEl.value));
    durationPresetsEl.querySelectorAll('.duration-chip').forEach((chip) => {
      const mins = Number(/** @type {HTMLElement} */ (chip).dataset.minutes);
      chip.classList.toggle('active', mins === current);
    });
  }

  function validateDurationInput() {
    const raw = blockMinutesEl.value.trim();
    if (!raw) {
      setValidationHint('');
      return;
    }
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 1 || num > 360) {
      setValidationHint('Duration must be between 1 and 360 minutes.');
    } else if (!Number.isInteger(num)) {
      setValidationHint('Fractional minutes will be rounded to the nearest whole minute.');
    } else {
      setValidationHint('');
    }
  }

  function open() {
    const taskRadio = /** @type {HTMLInputElement | null} */ (
      addBlockModal.querySelector('input[name="block-type"][value="task"]')
    );
    if (taskRadio) taskRadio.checked = true;
    blockNameEl.value = '';
    blockMinutesEl.value = '25';
    setValidationHint('');
    syncDurationChips();

    if (win.PomomoModal) {
      win.PomomoModal.open(addBlockModal, blockNameEl);
    } else {
      addBlockModal.classList.remove('hidden');
      requestAnimationFrame(() => blockNameEl.focus());
    }
  }

  function close() {
    setValidationHint('');
    if (win.PomomoModal) {
      win.PomomoModal.close(addBlockModal);
    } else {
      addBlockModal.classList.add('hidden');
    }
  }

  blockTypeInputs.forEach((node) => {
    const input = /** @type {HTMLInputElement} */ (node);
    input.addEventListener('change', () => {
      const currentVal = Math.round(Number(blockMinutesEl.value));
      if (input.value === 'break' && (Number.isNaN(currentVal) || currentVal === 25)) {
        blockMinutesEl.value = '5';
      } else if (input.value === 'task' && (Number.isNaN(currentVal) || currentVal === 5)) {
        blockMinutesEl.value = '25';
      }
      validateDurationInput();
      syncDurationChips();
    });
  });

  blockMinutesEl.addEventListener('input', () => {
    validateDurationInput();
    syncDurationChips();
  });

  if (durationPresetsEl) {
    durationPresetsEl.addEventListener('click', (e) => {
      const btn = /** @type {HTMLElement | null} */ (
        /** @type {HTMLElement} */ (e.target).closest('.duration-chip')
      );
      if (!btn || !btn.dataset.minutes) return;
      blockMinutesEl.value = btn.dataset.minutes;
      setValidationHint('');
      syncDurationChips();
    });
  }

  function submit() {
    const type = getSelectedBlockType();
    const rawStr = blockMinutesEl.value.trim();
    const parsed = rawStr === '' ? NaN : Number(rawStr);
    const defaultMins = type === 'task' ? 25 : 5;
    const duration = Number.isFinite(parsed)
      ? Math.max(1, Math.min(360, Math.round(parsed)))
      : defaultMins;

    /** @type {{ type: StepType, label: string, duration: number }} */
    const block = {
      type,
      label: blockNameEl.value.trim() || (type === 'task' ? 'New task' : 'Break'),
      duration,
    };

    win.dispatchEvent(new CustomEvent('pomomo:block-added', { detail: block }));
    close();
  }

  saveBtn.addEventListener('click', submit);
  cancelBtn.addEventListener('click', close);
  closeBtn.addEventListener('click', close);

  addBlockModal.addEventListener('click', (e) => {
    if (e.target === addBlockModal) {
      close();
    }
  });

  addBlockModal.addEventListener('keydown', (e) => {
    if (!isOpen()) return;
    if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      submit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });

  win.PomomoAddBlock = { open, close, isOpen };
})();
