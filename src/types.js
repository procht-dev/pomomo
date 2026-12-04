// @ts-check
// Shared JSDoc typedefs mirroring src-tauri/src/storage.rs & commands.rs

/**
 * @typedef {'task' | 'break'} StepType
 */

/**
 * @typedef {Object} Theme
 * @property {string} name
 * @property {string} bgMain
 * @property {string} cardBg
 * @property {string} accentColor
 * @property {string} taskColor
 * @property {string} breakColor
 * @property {string} textColor
 */

/**
 * @typedef {Object} Settings
 * @property {boolean} autoStartTask
 * @property {boolean} soundEnabled
 * @property {number} volume
 * @property {boolean} nativeNotification
 * @property {Theme} theme
 */

/**
 * @typedef {Object} Step
 * @property {string} id
 * @property {StepType} type
 * @property {string} label
 * @property {number} duration
 */

/**
 * @typedef {Object} QueueState
 * @property {Step[]} steps
 * @property {string | null} activeId
 * @property {string[]} finishedIds
 * @property {number} remainingSeconds
 * @property {boolean} isPaused
 */

/**
 * @typedef {Object} Preset
 * @property {string} id
 * @property {string} name
 * @property {Step[]} steps
 */

/**
 * @typedef {Object} FinishedStepPayload
 * @property {StepType} type
 * @property {string} label
 */

/**
 * @typedef {Object} NativeNotificationPayload
 * @property {string} title
 * @property {string} body
 */

/**
 * @typedef {Object} CreatorLinks
 * @property {string} kofi
 * @property {string} patreon
 * @property {string} website
 */

/**
 * @typedef {Object} SettingUpdatedPayload
 * @property {string} key
 * @property {unknown} value
 */

/**
 * @typedef {Object} AppAPI
 * @property {boolean} isTauri
 * @property {(url: string) => Promise<boolean>} openExternal
 * @property {() => Promise<void>} minimizeWindow
 * @property {() => Promise<boolean>} togglePinWindow
 * @property {() => Promise<boolean>} getPinState
 * @property {() => Promise<void>} closeWindow
 * @property {() => Promise<Settings>} getSettings
 * @property {(key: keyof Settings, value: unknown) => Promise<unknown>} updateSetting
 * @property {(callback: (key: string, value: unknown) => void) => () => void} onSettingUpdated
 * @property {() => Promise<QueueState | null>} getQueueState
 * @property {(queueState: QueueState) => Promise<boolean>} saveQueueState
 * @property {() => Promise<Preset[]>} getPresets
 * @property {(presets: Preset[]) => Promise<boolean>} savePresets
 * @property {(step: FinishedStepPayload) => Promise<void>} openTimerNotification
 * @property {() => Promise<FinishedStepPayload | null>} takePendingNotification
 * @property {(payload: NativeNotificationPayload) => Promise<void>} showNativeNotification
 * @property {(callback: (step: FinishedStepPayload) => void) => () => void} onNotificationData
 */

/**
 * @typedef {Object} PomomoAddBlockController
 * @property {() => void} open
 * @property {() => void} close
 * @property {() => boolean} isOpen
 */

/**
 * @typedef {Object} PomomoSettingsController
 * @property {() => Promise<void>} open
 * @property {() => void} close
 * @property {() => boolean} isOpen
 * @property {() => Promise<void>} syncFromStore
 * @property {() => void} flushPendingUpdates
 */

/**
 * @typedef {Object} PomomoAudioHelper
 * @property {(volume?: number) => Promise<void>} playChime
 */

/**
 * @typedef {Object} PomomoModalManager
 * @property {(modalEl: HTMLElement | null, initialFocusEl?: HTMLElement | null) => void} open
 * @property {(modalEl: HTMLElement | null) => void} close
 * @property {() => boolean} isAnyOpen
 */

/**
 * @typedef {Object} TauriGlobal
 * @property {{ invoke: (cmd: string, args?: Record<string, unknown>) => Promise<any> }} [core]
 * @property {{ listen: (event: string, handler: (event: { payload: any }) => void) => Promise<() => void> }} [event]
 */

/**
 * @typedef {Window & typeof globalThis & {
 *   __TAURI__?: TauriGlobal,
 *   appAPI: AppAPI,
 *   applyTheme?: (theme: Partial<Theme>) => void,
 *   isColorDark?: (hex: string) => boolean,
 *   normalizeToHex6?: (hex: string | null | undefined, fallback?: string) => string,
 *   CREATOR_CONFIG?: CreatorLinks,
 *   getCreatorLinks?: () => CreatorLinks,
 *   PomomoAddBlock?: PomomoAddBlockController,
 *   PomomoSettings?: PomomoSettingsController,
 *   PomomoAudio?: PomomoAudioHelper,
 *   PomomoModal?: PomomoModalManager
 * }} PomomoWindow
 */
