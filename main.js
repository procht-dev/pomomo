const { app, BrowserWindow, ipcMain, Notification, powerMonitor, screen, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let addBlockWindow = null;
let notificationWindow = null;
let settingsWindow = null;

// ==========================================
// 1. Atomic Storage Engine
// ==========================================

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

function getUserDataPath(...subpaths) {
  try {
    return path.join(app.getPath('userData'), ...subpaths);
  } catch (e) {
    return path.join(__dirname, ...subpaths);
  }
}

function safeReadJson(filePath, fallbackData) {
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.error(`[Storage] Failed reading ${filePath}:`, err);
  }
  return fallbackData;
}

function safeWriteJson(filePath, data) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tempPath = `${filePath}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
    const payload = JSON.stringify(data, null, 2);
    fs.writeFileSync(tempPath, payload, 'utf8');

    try {
      fs.renameSync(tempPath, filePath);
    } catch (renameErr) {
      // Windows fallback if rename encounters target lock
      fs.copyFileSync(tempPath, filePath);
      try { fs.unlinkSync(tempPath); } catch (_) {}
    }
    return true;
  } catch (err) {
    console.error(`[Storage] Failed writing ${filePath}:`, err);
    return false;
  }
}

// Persistent Store Paths
const SETTINGS_FILE = getUserDataPath('settings.json');
const QUEUE_STATE_FILE = getUserDataPath('queue-state.json');
const PRESETS_FILE = getUserDataPath('presets.json');

let settings = (() => {
  const loaded = safeReadJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  const merged = { ...DEFAULT_SETTINGS, ...loaded };
  if (loaded.theme) {
    merged.theme = { ...DEFAULT_SETTINGS.theme, ...loaded.theme };
  }
  return merged;
})();
safeWriteJson(SETTINGS_FILE, settings);

// ==========================================
// 2. Windows & Security Guards
// ==========================================

if (process.platform === 'win32') {
  app.setAppUserModelId('com.pomomo.app');
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

const APP_ICON_PATH = path.join(__dirname, 'assets', 'icons', process.platform === 'win32' ? 'icon.ico' : 'icon.png');

function getThemeBg() {
  return (settings.theme && settings.theme.bgMain) ? settings.theme.bgMain : '#FCF8F8';
}

function attachSecurityGuards(win) {
  // Prevent arbitrary navigation or drag-and-drop file navigation
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
      if (url.startsWith('http://') || url.startsWith('https://')) {
        shell.openExternal(url);
      }
    }
  });

  // Block popup windows; route external links to OS browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
}

// IPC Sender Verification
function isAuthorizedSender(event) {
  if (!event || !event.senderFrame) return false;
  const url = event.senderFrame.url;
  return typeof url === 'string' && url.startsWith('file://');
}

// ==========================================
// 3. Window Factories
// ==========================================

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 380,
    height: 780,
    minWidth: 380,
    minHeight: 780,
    maxHeight: 780,
    resizable: false,
    title: 'Pomomo',
    frame: false,
    icon: APP_ICON_PATH,
    backgroundColor: getThemeBg(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  attachSecurityGuards(mainWindow);
  mainWindow.loadFile('index.html');

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (notificationWindow && !notificationWindow.isDestroyed()) {
      notificationWindow.close();
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.close();
    }
    if (addBlockWindow && !addBlockWindow.isDestroyed()) {
      addBlockWindow.close();
    }
  });

  if (process.env.NODE_ENV === 'development') {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }
}

function createAddBlockWindow() {
  if (addBlockWindow && !addBlockWindow.isDestroyed()) {
    addBlockWindow.focus();
    return;
  }

  addBlockWindow = new BrowserWindow({
    width: 460,
    height: 420,
    resizable: false,
    frame: false,
    title: 'Add block',
    parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : null,
    modal: true,
    backgroundColor: getThemeBg(),
    icon: APP_ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  attachSecurityGuards(addBlockWindow);
  addBlockWindow.loadFile('add-block.html');
  addBlockWindow.on('closed', () => {
    addBlockWindow = null;
  });
}

function createSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 400,
    height: 580,
    minWidth: 360,
    minHeight: 480,
    resizable: false,
    frame: false,
    title: 'Settings',
    parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : null,
    modal: true,
    icon: APP_ICON_PATH,
    backgroundColor: getThemeBg(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  attachSecurityGuards(settingsWindow);
  settingsWindow.loadFile('settings.html');
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

function getToastPosition(width, height) {
  let display;
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      display = screen.getDisplayMatching(mainWindow.getBounds());
    } catch (_) {
      display = screen.getPrimaryDisplay();
    }
  } else {
    display = screen.getPrimaryDisplay();
  }

  const workArea = (display && display.workArea) ? display.workArea : { x: 0, y: 0, width: 1920, height: 1080 };
  const margin = 20;
  const x = Math.round(workArea.x + workArea.width - width - margin);
  const y = Math.round(workArea.y + margin);
  return { x, y };
}

function createNotificationWindow(finishedStep) {
  const TOAST_WIDTH = 350;
  const TOAST_HEIGHT = 135;

  if (notificationWindow && !notificationWindow.isDestroyed()) {
    const { x, y } = getToastPosition(TOAST_WIDTH, TOAST_HEIGHT);
    notificationWindow.setPosition(x, y);
    notificationWindow.showInactive();
    notificationWindow.webContents.send('notification-data', finishedStep);
    return;
  }

  const { x, y } = getToastPosition(TOAST_WIDTH, TOAST_HEIGHT);

  notificationWindow = new BrowserWindow({
    width: TOAST_WIDTH,
    height: TOAST_HEIGHT,
    x,
    y,
    resizable: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    title: 'Block finished',
    icon: APP_ICON_PATH,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  attachSecurityGuards(notificationWindow);
  notificationWindow.loadFile('finished-notification.html');
  notificationWindow.once('ready-to-show', () => {
    if (notificationWindow && !notificationWindow.isDestroyed()) {
      notificationWindow.showInactive();
      notificationWindow.webContents.send('notification-data', finishedStep);
    }
  });
  notificationWindow.on('closed', () => {
    notificationWindow = null;
  });
}

// ==========================================
// 4. Secure IPC Handlers with Schema Validation
// ==========================================

const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{3,8}$/;
function isValidHexColor(color) {
  return typeof color === 'string' && HEX_COLOR_REGEX.test(color.trim());
}

function sanitizeStep(step) {
  if (!step || typeof step !== 'object') return null;
  return {
    id: typeof step.id === 'string' ? step.id.slice(0, 100) : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    type: step.type === 'break' ? 'break' : 'task',
    label: typeof step.label === 'string' ? step.label.slice(0, 80).trim() || 'Task' : 'Task',
    duration: Math.max(1, Math.min(360, Number(step.duration) || 25)),
  };
}

// Window Actions
ipcMain.on('open-add-block-window', (event) => {
  if (!isAuthorizedSender(event)) return;
  createAddBlockWindow();
});

ipcMain.on('open-settings-window', (event) => {
  if (!isAuthorizedSender(event)) return;
  createSettingsWindow();
});

ipcMain.on('minimize-window', (event) => {
  if (!isAuthorizedSender(event)) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.minimize();
  }
});

ipcMain.on('pin-window', (event) => {
  if (!isAuthorizedSender(event)) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    const currentTop = mainWindow.isAlwaysOnTop();
    mainWindow.setAlwaysOnTop(!currentTop, 'floating');
  }
});

// External URL handler
ipcMain.handle('open-external', async (event, url) => {
  if (!isAuthorizedSender(event)) return false;
  if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
    await shell.openExternal(url);
    return true;
  }
  return false;
});

// Settings Handlers
ipcMain.handle('get-settings', (event) => {
  if (!isAuthorizedSender(event)) return DEFAULT_SETTINGS;
  return settings;
});

let themeUpdateTimer = null;
ipcMain.on('update-setting', (event, key, value) => {
  if (!isAuthorizedSender(event)) return;
  const ALLOWED_KEYS = ['autoStartTask', 'soundEnabled', 'volume', 'nativeNotification', 'theme'];
  if (!ALLOWED_KEYS.includes(key)) return;

  // Key validations
  if (key === 'volume' && (typeof value !== 'number' || value < 0 || value > 100)) return;
  if (['autoStartTask', 'soundEnabled', 'nativeNotification'].includes(key) && typeof value !== 'boolean') return;

  if (key === 'theme') {
    if (typeof value !== 'object' || !value) return;
    const sanitizedTheme = {};
    if (typeof value.name === 'string') {
      sanitizedTheme.name = value.name.slice(0, 50);
    }
    const colorKeys = ['bgMain', 'cardBg', 'accentColor', 'taskColor', 'breakColor', 'textColor'];
    for (const ck of colorKeys) {
      if (isValidHexColor(value[ck])) {
        sanitizedTheme[ck] = value[ck].trim();
      } else if (settings.theme && isValidHexColor(settings.theme[ck])) {
        sanitizedTheme[ck] = settings.theme[ck];
      }
    }
    value = sanitizedTheme;
  }

  settings[key] = value;
  safeWriteJson(SETTINGS_FILE, settings);

  if (key === 'theme' && value && isValidHexColor(value.bgMain)) {
    clearTimeout(themeUpdateTimer);
    themeUpdateTimer = setTimeout(() => {
      BrowserWindow.getAllWindows().forEach((win) => {
        if (!win.isDestroyed() && win !== notificationWindow) {
          try { win.setBackgroundColor(value.bgMain); } catch (_) {}
        }
      });
    }, 40);
  }

  BrowserWindow.getAllWindows().forEach((win) => {
    if (!win.isDestroyed()) {
      win.webContents.send('setting-updated', key, value);
    }
  });
});

// Atomic Queue State Handlers (Disk-Backed)
ipcMain.handle('get-queue-state', (event) => {
  if (!isAuthorizedSender(event)) return null;
  return safeReadJson(QUEUE_STATE_FILE, null);
});

ipcMain.handle('save-queue-state', (event, queueState) => {
  if (!isAuthorizedSender(event)) return false;
  if (!queueState || typeof queueState !== 'object') return false;

  const rawSteps = Array.isArray(queueState.steps) ? queueState.steps.slice(0, 500) : [];
  const sanitizedSteps = [];
  for (const s of rawSteps) {
    const sanitized = sanitizeStep(s);
    if (sanitized) sanitizedSteps.push(sanitized);
  }

  const sanitizedFinished = Array.isArray(queueState.finishedIds)
    ? queueState.finishedIds.filter((id) => typeof id === 'string').slice(0, 500)
    : [];

  const sanitizedQueueState = {
    steps: sanitizedSteps,
    activeId: typeof queueState.activeId === 'string' ? queueState.activeId.slice(0, 100) : null,
    finishedIds: sanitizedFinished,
    remainingSeconds: Math.max(0, Math.min(86400, Number(queueState.remainingSeconds) || 0)),
    isPaused: typeof queueState.isPaused === 'boolean' ? queueState.isPaused : true,
  };

  return safeWriteJson(QUEUE_STATE_FILE, sanitizedQueueState);
});

// Atomic Presets Handlers (Disk-Backed)
ipcMain.handle('get-presets', (event) => {
  if (!isAuthorizedSender(event)) return [];
  const presets = safeReadJson(PRESETS_FILE, []);
  return Array.isArray(presets) ? presets : [];
});

ipcMain.handle('save-presets', (event, presets) => {
  if (!isAuthorizedSender(event)) return false;
  if (!Array.isArray(presets)) return false;

  const sanitizedPresets = [];
  const slicePresets = presets.slice(0, 50);
  for (const p of slicePresets) {
    if (!p || typeof p !== 'object') continue;
    const rawSteps = Array.isArray(p.steps) ? p.steps.slice(0, 100) : [];
    const sanitizedSteps = [];
    for (const s of rawSteps) {
      const sanitized = sanitizeStep(s);
      if (sanitized) sanitizedSteps.push(sanitized);
    }
    sanitizedPresets.push({
      id: typeof p.id === 'string' ? p.id.slice(0, 100) : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      name: typeof p.name === 'string' ? p.name.slice(0, 80).trim() || 'Preset' : 'Preset',
      steps: sanitizedSteps,
    });
  }

  return safeWriteJson(PRESETS_FILE, sanitizedPresets);
});

// Block Creation
ipcMain.on('add-block-submit', (event, block) => {
  if (!isAuthorizedSender(event)) return;
  const sanitizedBlock = sanitizeStep(block);
  if (!sanitizedBlock) return;

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('block-added', sanitizedBlock);
  }

  if (addBlockWindow && !addBlockWindow.isDestroyed()) {
    addBlockWindow.close();
  }
});

// Timer Notifications
ipcMain.on('open-timer-notification', (event, step) => {
  if (!isAuthorizedSender(event)) return;
  const safeStep = {
    type: step && step.type === 'break' ? 'break' : 'task',
    label: step && typeof step.label === 'string' ? step.label.slice(0, 80) : 'Step',
  };
  createNotificationWindow(safeStep);
});

ipcMain.on('show-native-notification', (event, payload) => {
  if (!isAuthorizedSender(event)) return;
  if (Notification.isSupported()) {
    new Notification({
      title: typeof payload?.title === 'string' ? payload.title.slice(0, 100) : 'Pomomo',
      body: typeof payload?.body === 'string' ? payload.body.slice(0, 200) : '',
      icon: path.join(__dirname, 'assets', 'icons', 'timer.png'),
    }).show();
  }
});

// ==========================================
// 5. OS Power & Sleep Lifecycle
// ==========================================

powerMonitor.on('suspend', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('power-suspend');
  }
});

powerMonitor.on('resume', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('power-resume');
  }
});

// ==========================================
// 6. Application Lifecycle
// ==========================================

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

