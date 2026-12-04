// @ts-check

(function () {
  /** @type {PomomoWindow} */
  const win = /** @type {PomomoWindow} */ (/** @type {unknown} */ (window));

  const FALLBACK_SETTINGS_KEY = 'pomomo_fallback_settings_v1';
  const FALLBACK_QUEUE_KEY = 'pomomo_state_v1';
  const FALLBACK_PRESETS_KEY = 'pomomo_custom_presets_v1';

  /** @type {Settings} */
  const DEFAULT_SETTINGS = {
    autoStartTask: false,
    soundEnabled: true,
    volume: 80,
    nativeNotification: true,
    theme: {
      name: 'Pastel Rose',
      bgMain: '#FCF8F8',
      cardBg: '#FFFFFF',
      accentColor: '#E87A7A',
      taskColor: '#FFF5F5',
      breakColor: '#48A87C',
      textColor: '#382A2A',
    },
  };

  // Global uncaught error & unhandled rejection resilience
  win.addEventListener('error', (event) => {
    console.error('[Pomomo Uncaught Error]', event.message, event.error || '');
  });

  win.addEventListener('unhandledrejection', (event) => {
    console.error('[Pomomo Unhandled Rejection]', event.reason);
  });

  function getTauri() {
    return typeof win !== 'undefined' && win.__TAURI__ ? win.__TAURI__ : null;
  }

  function hasTauriCore() {
    const tauri = getTauri();
    return Boolean(tauri && tauri.core && typeof tauri.core.invoke === 'function');
  }

  /**
   * @param {string} cmd
   * @param {Record<string, unknown>} [args]
   * @returns {Promise<any>}
   */
  async function invoke(cmd, args = {}) {
    const tauri = getTauri();
    if (!tauri || !tauri.core || typeof tauri.core.invoke !== 'function') {
      throw new Error(`Tauri runtime unavailable for command: ${cmd}`);
    }
    return tauri.core.invoke(cmd, args);
  }

  /**
   * @param {string} eventName
   * @param {(payload: any) => void} handler
   * @returns {() => void}
   */
  function listenEvent(eventName, handler) {
    if (typeof handler !== 'function') return () => {};
    const tauri = getTauri();
    if (tauri && tauri.event && typeof tauri.event.listen === 'function') {
      /** @type {(() => void) | null} */
      let unlistenFn = null;
      let cancelled = false;
      tauri.event
        .listen(eventName, (event) => {
          handler(event.payload);
        })
        .then((unlisten) => {
          if (cancelled) {
            unlisten();
          } else {
            unlistenFn = unlisten;
          }
        })
        .catch((err) => {
          console.error(`[appAPI] Failed listening to "${eventName}":`, err);
        });

      return () => {
        cancelled = true;
        if (typeof unlistenFn === 'function') {
          unlistenFn();
          unlistenFn = null;
        }
      };
    }

    const domEventName = `pomomo:${eventName}`;
    /** @param {Event} e */
    const listener = (e) => {
      handler(/** @type {CustomEvent} */ (e).detail);
    };
    win.addEventListener(domEventName, listener);
    return () => win.removeEventListener(domEventName, listener);
  }

  /** @returns {Settings} */
  function readFallbackSettings() {
    try {
      const raw = localStorage.getItem(FALLBACK_SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS, theme: { ...DEFAULT_SETTINGS.theme } };
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        theme: { ...DEFAULT_SETTINGS.theme, ...(parsed.theme || {}) },
      };
    } catch (_) {
      return { ...DEFAULT_SETTINGS, theme: { ...DEFAULT_SETTINGS.theme } };
    }
  }

  /** @param {Settings} settings */
  function writeFallbackSettings(settings) {
    try {
      localStorage.setItem(FALLBACK_SETTINGS_KEY, JSON.stringify(settings));
    } catch (_) {}
  }

  /** @type {AppAPI} */
  const appAPI = {
    get isTauri() {
      return hasTauriCore();
    },

    async openExternal(url) {
      if (hasTauriCore()) {
        try {
          return Boolean(await invoke('open_external', { url }));
        } catch (err) {
          console.error('[appAPI] openExternal failed:', err);
          return false;
        }
      }
      if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
        win.open(url, '_blank', 'noopener,noreferrer');
        return true;
      }
      return false;
    },

    async minimizeWindow() {
      if (hasTauriCore()) {
        try {
          await invoke('minimize_window');
        } catch (err) {
          console.error('[appAPI] minimizeWindow failed:', err);
        }
      }
    },

    async togglePinWindow() {
      if (hasTauriCore()) {
        try {
          return Boolean(await invoke('toggle_pin_window'));
        } catch (err) {
          console.error('[appAPI] togglePinWindow failed:', err);
          return false;
        }
      }
      return false;
    },

    async getPinState() {
      if (hasTauriCore()) {
        try {
          return Boolean(await invoke('get_pin_state'));
        } catch (err) {
          console.error('[appAPI] getPinState failed:', err);
          return false;
        }
      }
      return false;
    },

    async closeWindow() {
      if (hasTauriCore()) {
        try {
          await invoke('close_window');
          return;
        } catch (err) {
          console.error('[appAPI] closeWindow failed:', err);
        }
      }
      win.close();
    },

    async getSettings() {
      if (hasTauriCore()) {
        try {
          const settings = await invoke('get_settings');
          if (settings && typeof settings === 'object') {
            writeFallbackSettings(settings);
            return settings;
          }
        } catch (err) {
          console.error('[appAPI] getSettings failed, falling back to cache:', err);
        }
      }
      return readFallbackSettings();
    },

    async updateSetting(key, value) {
      if (hasTauriCore()) {
        try {
          const updated = await invoke('update_setting', { key, value });
          const current = readFallbackSettings();
          /** @type {Record<string, unknown>} */ (current)[key] = updated;
          writeFallbackSettings(current);
          return updated;
        } catch (err) {
          console.error(`[appAPI] updateSetting("${key}") failed:`, err);
          return value;
        }
      }
      const current = readFallbackSettings();
      /** @type {Record<string, unknown>} */ (current)[key] = value;
      writeFallbackSettings(current);
      win.dispatchEvent(
        new CustomEvent('pomomo:setting-updated', { detail: { key, value } })
      );
      return value;
    },

    onSettingUpdated(callback) {
      if (typeof callback !== 'function') return () => {};
      return listenEvent('setting-updated', (payload) => {
        if (payload && typeof payload.key === 'string') {
          callback(payload.key, payload.value);
        }
      });
    },

    async getQueueState() {
      if (hasTauriCore()) {
        try {
          return await invoke('get_queue_state');
        } catch (err) {
          console.error('[appAPI] getQueueState failed:', err);
          return null;
        }
      }
      try {
        const raw = localStorage.getItem(FALLBACK_QUEUE_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (_) {
        return null;
      }
    },

    async saveQueueState(queueState) {
      if (hasTauriCore()) {
        try {
          return Boolean(await invoke('save_queue_state', { queueState }));
        } catch (err) {
          console.error('[appAPI] saveQueueState failed:', err);
          return false;
        }
      }
      try {
        localStorage.setItem(FALLBACK_QUEUE_KEY, JSON.stringify(queueState));
        return true;
      } catch (_) {
        return false;
      }
    },

    async getPresets() {
      if (hasTauriCore()) {
        try {
          const result = await invoke('get_presets');
          return Array.isArray(result) ? result : [];
        } catch (err) {
          console.error('[appAPI] getPresets failed:', err);
          return [];
        }
      }
      try {
        const raw = localStorage.getItem(FALLBACK_PRESETS_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch (_) {
        return [];
      }
    },

    async savePresets(presets) {
      if (hasTauriCore()) {
        try {
          return Boolean(await invoke('save_presets', { presets }));
        } catch (err) {
          console.error('[appAPI] savePresets failed:', err);
          return false;
        }
      }
      try {
        localStorage.setItem(FALLBACK_PRESETS_KEY, JSON.stringify(presets));
        return true;
      } catch (_) {
        return false;
      }
    },

    async openTimerNotification(step) {
      if (hasTauriCore()) {
        try {
          await invoke('open_timer_notification', { step });
        } catch (err) {
          console.error('[appAPI] openTimerNotification failed:', err);
        }
      }
    },

    async takePendingNotification() {
      if (hasTauriCore()) {
        try {
          return await invoke('take_pending_notification');
        } catch (err) {
          console.error('[appAPI] takePendingNotification failed:', err);
          return null;
        }
      }
      return null;
    },

    async showNativeNotification(payload) {
      if (hasTauriCore()) {
        try {
          await invoke('show_native_notification', { payload });
        } catch (err) {
          console.error('[appAPI] showNativeNotification failed:', err);
        }
      }
    },

    onNotificationData(callback) {
      if (typeof callback !== 'function') return () => {};
      return listenEvent('notification-data', callback);
    },
  };

  // Single lazily-initialized audio helper shared across main app & settings preview
  /** @type {HTMLAudioElement | null} */
  let chimeAudio = null;
  win.PomomoAudio = {
    async playChime(volume = 80) {
      try {
        if (!chimeAudio) {
          chimeAudio = new Audio('assets/audio/finish.mp3');
        }
        const numericVol = typeof volume === 'number' && Number.isFinite(volume) ? volume : 80;
        chimeAudio.volume = Math.max(0, Math.min(1, numericVol / 100));
        chimeAudio.currentTime = 0;
        await chimeAudio.play().catch(() => {});
      } catch (_) {}
    },
  };

  // Shared accessible modal focus trap + inert background manager
  /** @type {HTMLElement | null} */
  let previousActiveElement = null;
  /** @type {HTMLElement[]} */
  const openModalStack = [];
  const trapHandlers = new WeakMap();

  function getBackgroundRegions() {
    return Array.from(document.querySelectorAll('#app-header, #app-main, #app-footer'));
  }

  /** @param {boolean} isInert */
  function setBackgroundInert(isInert) {
    for (const el of getBackgroundRegions()) {
      /** @type {HTMLElement} */ (el).inert = isInert;
    }
  }

  /** @param {HTMLElement} container */
  function getFocusableElements(container) {
    const selectors = [
      'button:not([disabled])',
      'input:not([disabled]):not([type="hidden"])',
      'select:not([disabled])',
      'textarea:not([disabled])',
      '[href]',
      '[tabindex]:not([tabindex="-1"])',
    ].join(',');
    return Array.from(container.querySelectorAll(selectors)).filter((node) => {
      const el = /** @type {HTMLElement} */ (node);
      return el.offsetParent !== null || el === document.activeElement;
    });
  }

  win.PomomoModal = {
    open(modalEl, initialFocusEl) {
      if (!modalEl) return;
      if (openModalStack.length === 0 && document.activeElement instanceof HTMLElement) {
        previousActiveElement = document.activeElement;
      }
      if (!openModalStack.includes(modalEl)) {
        openModalStack.push(modalEl);
      }

      setBackgroundInert(true);
      modalEl.classList.remove('hidden');

      if (!trapHandlers.has(modalEl)) {
        /** @param {KeyboardEvent} e */
        const trapHandler = (e) => {
          if (e.key !== 'Tab') return;
          const focusables = getFocusableElements(modalEl);
          if (focusables.length === 0) {
            e.preventDefault();
            return;
          }
          const first = /** @type {HTMLElement} */ (focusables[0]);
          const last = /** @type {HTMLElement} */ (focusables[focusables.length - 1]);
          const active = document.activeElement;
          if (e.shiftKey) {
            if (active === first || !modalEl.contains(active)) {
              e.preventDefault();
              last.focus();
            }
          } else if (active === last || !modalEl.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        };
        trapHandlers.set(modalEl, trapHandler);
        modalEl.addEventListener('keydown', trapHandler);
      }

      requestAnimationFrame(() => {
        if (initialFocusEl && typeof initialFocusEl.focus === 'function') {
          initialFocusEl.focus();
          return;
        }
        const focusables = getFocusableElements(modalEl);
        if (focusables.length > 0) {
          /** @type {HTMLElement} */ (focusables[0]).focus();
        }
      });
    },

    close(modalEl) {
      if (!modalEl) return;
      modalEl.classList.add('hidden');
      const idx = openModalStack.indexOf(modalEl);
      if (idx >= 0) {
        openModalStack.splice(idx, 1);
      }

      if (openModalStack.length === 0) {
        setBackgroundInert(false);
        const restoreTarget = previousActiveElement;
        previousActiveElement = null;
        if (restoreTarget && restoreTarget.isConnected) {
          requestAnimationFrame(() => restoreTarget.focus());
        }
      } else {
        const topModal = openModalStack[openModalStack.length - 1];
        const focusables = getFocusableElements(topModal);
        if (focusables.length > 0) {
          requestAnimationFrame(() => /** @type {HTMLElement} */ (focusables[0]).focus());
        }
      }
    },

    isAnyOpen() {
      return openModalStack.length > 0;
    },
  };

  win.appAPI = appAPI;
})();
