// @ts-check

(function () {
  /** @type {PomomoWindow} */
  const win = /** @type {PomomoWindow} */ (/** @type {unknown} */ (window));

  const THEME_CACHE_KEY = 'pomomo_theme_cache_v1';

  /**
   * Normalizes #RGB, #RGBA, #RRGGBB, or #RRGGBBAA into 7-char #RRGGBB for <input type="color"> and color math.
   * @param {string | undefined | null} hex
   * @param {string} [fallback='#FCF8F8']
   * @returns {string}
   */
  function normalizeToHex6(hex, fallback = '#FCF8F8') {
    if (!hex || typeof hex !== 'string') return fallback;
    const trimmed = hex.trim();
    if (!trimmed.startsWith('#')) return fallback;
    const body = trimmed.slice(1);
    if (!/^[0-9A-Fa-f]+$/.test(body)) return fallback;

    if (body.length === 3 || body.length === 4) {
      return (
        '#' +
        body[0] +
        body[0] +
        body[1] +
        body[1] +
        body[2] +
        body[2]
      ).toUpperCase();
    }
    if (body.length === 6 || body.length === 8) {
      return ('#' + body.slice(0, 6)).toUpperCase();
    }
    return fallback;
  }

  /**
   * @param {string} hex
   * @returns {{ r: number, g: number, b: number }}
   */
  function parseRgb(hex) {
    const norm = normalizeToHex6(hex, '#000000');
    return {
      r: parseInt(norm.slice(1, 3), 16) || 0,
      g: parseInt(norm.slice(3, 5), 16) || 0,
      b: parseInt(norm.slice(5, 7), 16) || 0,
    };
  }

  /**
   * WCAG 2.1 relative luminance.
   * @param {string} hex
   * @returns {number}
   */
  function getRelativeLuminance(hex) {
    const { r, g, b } = parseRgb(hex);
    /** @param {number} c */
    const toLinear = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  }

  /**
   * @param {number} l1
   * @param {number} l2
   * @returns {number}
   */
  function contrastRatio(l1, l2) {
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  /**
   * Returns '#FFFFFF' or '#1E1818' ensuring WCAG AA (>= 4.5:1) contrast against bgHex.
   * @param {string} bgHex
   * @returns {string}
   */
  function getAccessibleContrast(bgHex) {
    const bgLum = getRelativeLuminance(bgHex);
    const whiteRatio = contrastRatio(1.0, bgLum);
    const darkLum = getRelativeLuminance('#1E1818');
    const darkRatio = contrastRatio(bgLum, darkLum);

    if (whiteRatio >= 4.5) return '#FFFFFF';
    if (darkRatio >= 4.5) return '#1E1818';
    return whiteRatio >= darkRatio ? '#FFFFFF' : '#1E1818';
  }

  /**
   * Linearly mixes hexA toward hexB by weight (0..1).
   * @param {string} hexA
   * @param {string} hexB
   * @param {number} weight
   * @returns {string}
   */
  function mixHex(hexA, hexB, weight) {
    const a = parseRgb(hexA);
    const b = parseRgb(hexB);
    const t = Math.max(0, Math.min(1, weight));
    /** @param {number} n */
    const clampByte = (n) => Math.max(0, Math.min(255, Math.round(n)));
    const r = clampByte(a.r + (b.r - a.r) * t);
    const g = clampByte(a.g + (b.g - a.g) * t);
    const bl = clampByte(a.b + (b.b - a.b) * t);
    return (
      '#' +
      [r, g, bl].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()
    );
  }

  /**
   * @param {string} hex
   * @returns {boolean}
   */
  function isColorDark(hex) {
    const { r, g, b } = parseRgb(hex);
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    return brightness < 135;
  }

  /**
   * @param {string} hex
   * @param {string} alphaHex
   * @returns {string}
   */
  function getHexTint(hex, alphaHex) {
    const clean = normalizeToHex6(hex, '');
    return clean ? clean + alphaHex : hex;
  }

  /** @param {Partial<Theme> | null | undefined} theme */
  function applyTheme(theme) {
    if (!theme) return;
    const root = document.documentElement;

    const bgMain = normalizeToHex6(theme.bgMain, '#FCF8F8');
    const cardBg = normalizeToHex6(theme.cardBg, '#FFFFFF');
    const accent = normalizeToHex6(theme.accentColor, '#E87A7A');
    const taskBg = normalizeToHex6(theme.taskColor, '#FFF5F5');
    const breakColor = normalizeToHex6(theme.breakColor, '#48A87C');
    const isDark = isColorDark(bgMain);
    const textPrimary = normalizeToHex6(
      theme.textColor,
      isDark ? '#F1EEF8' : '#382A2A'
    );

    const primaryHover = isDark
      ? mixHex(accent, '#FFFFFF', 0.14)
      : mixHex(accent, '#000000', 0.12);
    const primaryContrast = getAccessibleContrast(accent);
    const primaryHoverContrast = getAccessibleContrast(primaryHover);

    root.style.setProperty('--bg-main', bgMain);
    root.style.setProperty('--card-bg', cardBg);
    root.style.setProperty('--primary-accent', accent);
    root.style.setProperty('--primary-hover', primaryHover);
    root.style.setProperty('--primary-contrast', primaryContrast);
    root.style.setProperty('--primary-hover-contrast', primaryHoverContrast);
    root.style.setProperty('--primary-glow', getHexTint(accent, '33'));
    root.style.setProperty('--primary-shadow', getHexTint(accent, '4D'));
    root.style.setProperty('--border-focus', accent);
    root.style.setProperty('--task-bg', taskBg);

    root.style.setProperty('--break-accent', breakColor);
    root.style.setProperty('--break-border', getHexTint(breakColor, '40'));
    root.style.setProperty('--break-bg', getHexTint(breakColor, isDark ? '18' : '14'));
    root.style.setProperty('--break-badge-bg', getHexTint(breakColor, isDark ? '28' : '22'));

    if (isDark) {
      root.style.colorScheme = 'dark';
      root.classList.add('dark-theme');
      root.style.setProperty('--border-color', 'rgba(255, 255, 255, 0.12)');
      root.style.setProperty('--secondary-bg', 'rgba(255, 255, 255, 0.08)');
      root.style.setProperty('--secondary-hover', 'rgba(255, 255, 255, 0.14)');
      root.style.setProperty('--text-primary', textPrimary);
      root.style.setProperty('--text-secondary', mixHex(textPrimary, bgMain, 0.36));
      root.style.setProperty('--shadow-sm', '0 4px 14px rgba(0, 0, 0, 0.28)');
      root.style.setProperty('--shadow-md', '0 12px 30px rgba(0, 0, 0, 0.44)');
      root.style.setProperty('--danger-accent', '#FF6B6B');
      root.style.setProperty('--danger-bg', 'rgba(255, 107, 107, 0.16)');
    } else {
      root.style.colorScheme = 'light';
      root.classList.remove('dark-theme');
      root.style.setProperty('--border-color', mixHex(bgMain, '#000000', 0.09));
      root.style.setProperty('--secondary-bg', mixHex(bgMain, accent, 0.07));
      root.style.setProperty('--secondary-hover', mixHex(bgMain, accent, 0.14));
      root.style.setProperty('--text-primary', textPrimary);
      root.style.setProperty('--text-secondary', mixHex(textPrimary, bgMain, 0.34));
      root.style.setProperty('--shadow-sm', '0 4px 12px rgba(24, 20, 28, 0.06)');
      root.style.setProperty('--shadow-md', '0 10px 28px rgba(24, 20, 28, 0.12)');
      root.style.setProperty('--danger-accent', '#C93B3B');
      root.style.setProperty('--danger-bg', 'rgba(201, 59, 59, 0.12)');
    }

    try {
      localStorage.setItem(THEME_CACHE_KEY, JSON.stringify(theme));
    } catch (_) {}
  }

  win.applyTheme = applyTheme;
  win.isColorDark = isColorDark;
  win.normalizeToHex6 = normalizeToHex6;

  // Synchronous initial cache application for zero-flicker startup
  try {
    const cached = localStorage.getItem(THEME_CACHE_KEY);
    if (cached) {
      applyTheme(JSON.parse(cached));
    }
  } catch (_) {}

  if (win.appAPI && win.appAPI.getSettings) {
    win.appAPI
      .getSettings()
      .then((settings) => {
        if (settings && settings.theme) {
          applyTheme(settings.theme);
        }
      })
      .catch(() => {});
  }

  /** @type {(() => void) | null} */
  let unlistenThemeUpdate = null;
  if (win.appAPI && win.appAPI.onSettingUpdated) {
    unlistenThemeUpdate = win.appAPI.onSettingUpdated((key, value) => {
      if (key === 'theme' && value && typeof value === 'object') {
        applyTheme(/** @type {Partial<Theme>} */ (value));
      }
    });
  }

  win.addEventListener('beforeunload', () => {
    if (typeof unlistenThemeUpdate === 'function') {
      unlistenThemeUpdate();
      unlistenThemeUpdate = null;
    }
  });
})();
