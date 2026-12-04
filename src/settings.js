// @ts-check

(function () {
  /** @type {PomomoWindow} */
  const win = /** @type {PomomoWindow} */ (/** @type {unknown} */ (window));

  const settingsModalEl = document.getElementById('settings-modal');
  const closeBtnEl = document.getElementById('close-settings-btn');
  const autoStartInput = /** @type {HTMLInputElement | null} */ (document.getElementById('auto-start-task'));
  const soundEnabledInput = /** @type {HTMLInputElement | null} */ (document.getElementById('sound-enabled'));
  const soundVolumeInput = /** @type {HTMLInputElement | null} */ (document.getElementById('sound-volume'));
  const volumeValEl = document.getElementById('volume-val');
  const nativeNotificationInput = /** @type {HTMLInputElement | null} */ (document.getElementById('native-notification'));

  // Theme Elements
  const themeBgInput = /** @type {HTMLInputElement | null} */ (document.getElementById('theme-bg'));
  const themeCardInput = /** @type {HTMLInputElement | null} */ (document.getElementById('theme-card'));
  const themeAccentInput = /** @type {HTMLInputElement | null} */ (document.getElementById('theme-accent'));
  const themeTaskInput = /** @type {HTMLInputElement | null} */ (document.getElementById('theme-task'));
  const themeBreakInput = /** @type {HTMLInputElement | null} */ (document.getElementById('theme-break'));

  const themeBgVal = document.getElementById('theme-bg-val');
  const themeCardVal = document.getElementById('theme-card-val');
  const themeAccentVal = document.getElementById('theme-accent-val');
  const themeTaskVal = document.getElementById('theme-task-val');
  const themeBreakVal = document.getElementById('theme-break-val');

  const resetThemeBtn = document.getElementById('reset-theme-btn');
  const themePresetBtns = document.querySelectorAll('.theme-preset-chip');

  if (
    !settingsModalEl ||
    !closeBtnEl ||
    !autoStartInput ||
    !soundEnabledInput ||
    !soundVolumeInput ||
    !volumeValEl ||
    !nativeNotificationInput ||
    !themeBgInput ||
    !themeCardInput ||
    !themeAccentInput ||
    !themeTaskInput ||
    !themeBreakInput ||
    !themeBgVal ||
    !themeCardVal ||
    !themeAccentVal ||
    !themeTaskVal ||
    !themeBreakVal ||
    !resetThemeBtn
  ) {
    return;
  }

  const settingsModal = settingsModalEl;
  const closeBtn = closeBtnEl;

  /** @type {Record<string, Theme>} */
  const THEME_PRESETS = {
    rose: {
      name: 'Pastel Rose',
      bgMain: '#FCF8F8',
      cardBg: '#FFFFFF',
      accentColor: '#E87A7A',
      taskColor: '#FFF5F5',
      breakColor: '#48A87C',
      textColor: '#382A2A',
    },
    lavender: {
      name: 'Lavender Mist',
      bgMain: '#F8F7FD',
      cardBg: '#FFFFFF',
      accentColor: '#8474E8',
      taskColor: '#F3F0FE',
      breakColor: '#3EAF92',
      textColor: '#2D274A',
    },
    matcha: {
      name: 'Matcha Sage',
      bgMain: '#F5F9F6',
      cardBg: '#FFFFFF',
      accentColor: '#4CA47A',
      taskColor: '#EDF7F1',
      breakColor: '#E28E4A',
      textColor: '#24382C',
    },
    sunset: {
      name: 'Sunset Warm',
      bgMain: '#FFF7F2',
      cardBg: '#FFFFFF',
      accentColor: '#E2764B',
      taskColor: '#FFF1E8',
      breakColor: '#469FA4',
      textColor: '#3E2B22',
    },
    midnight: {
      name: 'Midnight Slate',
      bgMain: '#1A1820',
      cardBg: '#24202C',
      accentColor: '#B085F5',
      taskColor: '#2D273A',
      breakColor: '#4CD9B0',
      textColor: '#F1EEF8',
    },
  };

  // Populate preset preview swatch dots from THEME_PRESETS (no inline style attributes in HTML)
  themePresetBtns.forEach((node) => {
    const btn = /** @type {HTMLElement} */ (node);
    const key = btn.dataset.theme;
    const dot = /** @type {HTMLElement | null} */ (btn.querySelector('.theme-preview-dot'));
    if (key && THEME_PRESETS[key] && dot) {
      dot.style.backgroundColor = THEME_PRESETS[key].accentColor;
    }
  });

  /** @type {Theme} */
  let activeTheme = { ...THEME_PRESETS.rose };
  /** @type {number | null} */
  let themeIpcDebounceTimer = null;
  /** @type {number | null} */
  let volumeDebounceTimer = null;
  /** @type {Promise<void> | null} */
  let openInFlight = null;

  /**
   * @param {string | undefined | null} hex
   * @param {string} fallback
   * @returns {string}
   */
  function normalizeHex6(hex, fallback) {
    if (win.normalizeToHex6) {
      return win.normalizeToHex6(hex, fallback);
    }
    return fallback;
  }

  /** @param {string} hex */
  function isColorDark(hex) {
    return win.isColorDark ? win.isColorDark(hex) : false;
  }

  /** @param {Theme} theme */
  function applyThemePreview(theme) {
    if (win.applyTheme) {
      win.applyTheme(theme);
    }
  }

  /**
   * @param {Partial<Theme> | null | undefined} theme
   * @returns {string | null}
   */
  function detectMatchingPreset(theme) {
    if (!theme) return null;
    for (const [key, preset] of Object.entries(THEME_PRESETS)) {
      if (
        preset.bgMain.toLowerCase() === normalizeHex6(theme.bgMain || '', '').toLowerCase() &&
        preset.cardBg.toLowerCase() === normalizeHex6(theme.cardBg || '', '').toLowerCase() &&
        preset.accentColor.toLowerCase() === normalizeHex6(theme.accentColor || '', '').toLowerCase() &&
        preset.taskColor.toLowerCase() === normalizeHex6(theme.taskColor || '', '').toLowerCase() &&
        preset.breakColor.toLowerCase() === normalizeHex6(theme.breakColor || '', '').toLowerCase()
      ) {
        return key;
      }
    }
    return null;
  }

  /** @param {string | null} themeKey */
  function updateActivePresetChip(themeKey) {
    themePresetBtns.forEach((node) => {
      const btn = /** @type {HTMLElement} */ (node);
      btn.classList.toggle('active', Boolean(themeKey && btn.dataset.theme === themeKey));
    });
  }

  /** @param {Theme} theme */
  function updateInputsFromTheme(theme) {
    if (!theme) return;
    const bgHex = normalizeHex6(theme.bgMain, '#FCF8F8');
    const cardHex = normalizeHex6(theme.cardBg, '#FFFFFF');
    const accentHex = normalizeHex6(theme.accentColor, '#E87A7A');
    const taskHex = normalizeHex6(theme.taskColor, '#FFF5F5');
    const breakHex = normalizeHex6(theme.breakColor, '#48A87C');

    if (themeBgInput) themeBgInput.value = bgHex;
    if (themeBgVal) themeBgVal.textContent = bgHex;

    if (themeCardInput) themeCardInput.value = cardHex;
    if (themeCardVal) themeCardVal.textContent = cardHex;

    if (themeAccentInput) themeAccentInput.value = accentHex;
    if (themeAccentVal) themeAccentVal.textContent = accentHex;

    if (themeTaskInput) themeTaskInput.value = taskHex;
    if (themeTaskVal) themeTaskVal.textContent = taskHex;

    if (themeBreakInput) themeBreakInput.value = breakHex;
    if (themeBreakVal) themeBreakVal.textContent = breakHex;

    updateActivePresetChip(detectMatchingPreset(theme));
  }

  function dispatchThemeUpdate(immediate = false) {
    const matchedKey = detectMatchingPreset(activeTheme);
    activeTheme.name = matchedKey ? THEME_PRESETS[matchedKey].name : 'Custom';
    updateActivePresetChip(matchedKey);
    applyThemePreview(activeTheme);

    if (themeIpcDebounceTimer !== null) {
      clearTimeout(themeIpcDebounceTimer);
      themeIpcDebounceTimer = null;
    }
    if (immediate) {
      win.appAPI.updateSetting('theme', { ...activeTheme });
    } else {
      themeIpcDebounceTimer = win.setTimeout(() => {
        themeIpcDebounceTimer = null;
        win.appAPI.updateSetting('theme', { ...activeTheme });
      }, 50);
    }
  }

  function flushPendingUpdates() {
    if (themeIpcDebounceTimer !== null) {
      clearTimeout(themeIpcDebounceTimer);
      themeIpcDebounceTimer = null;
      win.appAPI.updateSetting('theme', { ...activeTheme });
    }
    if (volumeDebounceTimer !== null && soundVolumeInput) {
      clearTimeout(volumeDebounceTimer);
      volumeDebounceTimer = null;
      win.appAPI.updateSetting('volume', Number(soundVolumeInput.value));
    }
  }

  async function syncFromStore() {
    const settings = (await win.appAPI.getSettings()) || {};

    if (autoStartInput) autoStartInput.checked = !!settings.autoStartTask;
    if (soundEnabledInput) soundEnabledInput.checked = settings.soundEnabled !== false;
    const vol = typeof settings.volume === 'number' ? settings.volume : 80;
    if (soundVolumeInput) {
      soundVolumeInput.value = String(vol);
      soundVolumeInput.setAttribute('aria-valuetext', `${vol}%`);
    }
    if (volumeValEl) volumeValEl.textContent = `${vol}%`;
    if (nativeNotificationInput) {
      nativeNotificationInput.checked = settings.nativeNotification !== false;
    }

    if (settings.theme) {
      activeTheme = { ...THEME_PRESETS.rose, ...settings.theme };
    }
    updateInputsFromTheme(activeTheme);
    applyThemePreview(activeTheme);
  }

  function isOpen() {
    return !settingsModal.classList.contains('hidden');
  }

  async function open() {
    if (openInFlight) return openInFlight;
    openInFlight = (async () => {
      try {
        await syncFromStore();
      } catch (err) {
        console.error('[Settings] Failed syncing settings:', err);
        updateInputsFromTheme(activeTheme);
      } finally {
        openInFlight = null;
      }

      if (win.PomomoModal) {
        win.PomomoModal.open(settingsModal, closeBtn);
      } else {
        settingsModal.classList.remove('hidden');
        requestAnimationFrame(() => closeBtn.focus());
      }
    })();
    return openInFlight;
  }

  function close() {
    flushPendingUpdates();
    if (win.PomomoModal) {
      win.PomomoModal.close(settingsModal);
    } else {
      settingsModal.classList.add('hidden');
    }
  }

  closeBtn.addEventListener('click', close);
  settingsModal.addEventListener('click', (e) => {
    if (e.target === settingsModal) {
      close();
    }
  });

  // General Settings Handlers
  autoStartInput.addEventListener('change', () => {
    win.appAPI.updateSetting('autoStartTask', autoStartInput.checked);
  });

  soundEnabledInput.addEventListener('change', () => {
    win.appAPI.updateSetting('soundEnabled', soundEnabledInput.checked);
  });

  soundVolumeInput.addEventListener('input', () => {
    const val = Number(soundVolumeInput.value);
    volumeValEl.textContent = `${val}%`;
    soundVolumeInput.setAttribute('aria-valuetext', `${val}%`);
    if (volumeDebounceTimer !== null) {
      clearTimeout(volumeDebounceTimer);
    }
    volumeDebounceTimer = win.setTimeout(() => {
      volumeDebounceTimer = null;
      win.appAPI.updateSetting('volume', val);
    }, 40);
  });

  soundVolumeInput.addEventListener('change', () => {
    const val = Number(soundVolumeInput.value);
    if (volumeDebounceTimer !== null) {
      clearTimeout(volumeDebounceTimer);
      volumeDebounceTimer = null;
    }
    win.appAPI.updateSetting('volume', val);
    if (soundEnabledInput.checked && val > 0 && win.PomomoAudio) {
      win.PomomoAudio.playChime(val);
    }
  });

  nativeNotificationInput.addEventListener('change', () => {
    win.appAPI.updateSetting('nativeNotification', nativeNotificationInput.checked);
  });

  /**
   * Color Picker Handlers (live preview on input, guaranteed flush on change)
   * @param {HTMLInputElement} inputEl
   * @param {HTMLElement} labelEl
   * @param {'bgMain' | 'cardBg' | 'accentColor' | 'taskColor' | 'breakColor'} field
   * @param {(hex: string) => void} [onUpdate]
   */
  function bindColorPicker(inputEl, labelEl, field, onUpdate) {
    /** @param {boolean} immediate */
    const handle = (immediate) => {
      const val = normalizeHex6(inputEl.value, activeTheme[field]);
      activeTheme[field] = val;
      if (onUpdate) onUpdate(val);
      labelEl.textContent = val;
      dispatchThemeUpdate(immediate);
    };
    inputEl.addEventListener('input', () => handle(false));
    inputEl.addEventListener('change', () => handle(true));
  }

  bindColorPicker(themeBgInput, themeBgVal, 'bgMain', (hex) => {
    activeTheme.textColor = isColorDark(hex) ? '#F1EEF8' : '#382A2A';
  });
  bindColorPicker(themeCardInput, themeCardVal, 'cardBg');
  bindColorPicker(themeAccentInput, themeAccentVal, 'accentColor');
  bindColorPicker(themeTaskInput, themeTaskVal, 'taskColor');
  bindColorPicker(themeBreakInput, themeBreakVal, 'breakColor');

  // Preset Buttons
  themePresetBtns.forEach((node) => {
    const btn = /** @type {HTMLElement} */ (node);
    btn.addEventListener('click', () => {
      const key = btn.dataset.theme;
      if (key && THEME_PRESETS[key]) {
        activeTheme = { ...THEME_PRESETS[key] };
        updateInputsFromTheme(activeTheme);
        dispatchThemeUpdate(true);
      }
    });
  });

  // Reset Theme
  resetThemeBtn.addEventListener('click', () => {
    activeTheme = { ...THEME_PRESETS.rose };
    updateInputsFromTheme(activeTheme);
    dispatchThemeUpdate(true);
  });

  // Support the Maker Handlers
  const supportKofiBtn = document.getElementById('support-kofi-btn');
  const supportPatreonBtn = document.getElementById('support-patreon-btn');
  const supportWebsiteBtn = document.getElementById('support-website-btn');

  function links() {
    return win.getCreatorLinks
      ? win.getCreatorLinks()
      : {
          kofi: 'https://ko-fi.com/yourname',
          patreon: 'https://patreon.com/yourname',
          website: 'https://github.com/yourname/pomomo',
        };
  }

  if (supportKofiBtn) {
    supportKofiBtn.addEventListener('click', () => {
      win.appAPI.openExternal(links().kofi);
    });
  }

  if (supportPatreonBtn) {
    supportPatreonBtn.addEventListener('click', () => {
      win.appAPI.openExternal(links().patreon);
    });
  }

  if (supportWebsiteBtn) {
    supportWebsiteBtn.addEventListener('click', () => {
      win.appAPI.openExternal(links().website);
    });
  }

  win.PomomoSettings = { open, close, isOpen, syncFromStore, flushPendingUpdates };
})();
