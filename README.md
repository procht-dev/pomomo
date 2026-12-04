# Pomomo

A lightweight desktop Pomodoro planner built with **Tauri v2** (Rust backend + vanilla HTML/CSS/JS frontend). Build custom session queues with task and break blocks, drag to reorder them, save reusable session presets, and personalize your theme.

## Features
- **Custom Task & Break Blocks** with adjustable durations (1–360 min) and inline editing
- **Draggable Session Queue** with live total duration, estimated end time, and inertial smooth scrolling
- **Drift-Free Countdown Timer** with SVG progress ring, sleep/suspend guard, and keyboard shortcuts (`Space`, `S`, `R`)
- **Reusable Session Presets** backed by atomic JSON persistence on disk
- **Themes & Live Color Customization** (5 curated presets + 5 custom color pickers, auto dark/light contrast)
- **Desktop Notifications** — floating always-on-top toast window + native OS notifications + volume-controlled completion chime
- **Single-Instance & Always-On-Top Pinning** with a custom frameless titlebar

## Prerequisites (Desktop)
- [Node.js](https://nodejs.org/) (v18+)
- [Rust toolchain](https://rustup.rs/) (`rustc` & `cargo`)
- **Windows**: Microsoft C++ Build Tools (*Desktop development with C++* workload) and WebView2 Runtime (pre-installed on Windows 10/11)

## Run & Build Locally
1. Install CLI dependencies:
   ```bash
   npm install
   ```
2. Run in development mode:
   ```bash
   npm run dev
   ```
3. Build a release desktop installer:
   ```bash
   npm run build
   ```
4. Regenerate app icons from a square PNG:
   ```bash
   npm run icon
   ```

## Project Structure
- `src/` — Frontend web assets served directly by Tauri (`frontendDist`)
  - `index.html` — Single-window app layout with in-app Add Block, Edit Block, Settings, and Confirmation modals
  - `finished-notification.html` / `finished-notification.js` — Floating always-on-top desktop toast window
  - `app-api.js` — Platform adapter wrapping Tauri v2 IPC (`window.__TAURI__`) with a browser `localStorage` fallback
  - `renderer.js` — Timer engine, queue management, drag-and-drop, presets, and shortcuts
  - `settings.js` / `add-block.js` / `theme.js` / `creator-config.js` — Modular frontend controllers & theming
  - `styles.css` — Visual styling and theme variables
  - `assets/` — Icons and audio cues
- `src-tauri/` — Native Rust backend (Tauri v2)
  - `src/lib.rs` — App bootstrap, single-instance lock, plugin registration, and lifecycle hooks (`mobile_entry_point` ready)
  - `src/commands.rs` — Validated IPC commands for settings, persistence, window controls, notifications, and floating toasts
  - `src/storage.rs` — Atomic JSON disk storage with schema validation and sanitization
  - `tauri.conf.json` & `capabilities/default.json` — Tauri v2 configuration and window permissions
