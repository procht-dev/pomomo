// @ts-check

(function () {
  /** @type {PomomoWindow} */
  const win = /** @type {PomomoWindow} */ (/** @type {unknown} */ (window));

  const toastCard = document.getElementById('toast-card');
  const toastIcon = document.getElementById('toast-icon');
  const toastBadge = document.getElementById('toast-badge');
  const finishedTitle = document.getElementById('finished-title');
  const finishedMessage = document.getElementById('finished-message');
  const okBtn = document.getElementById('ok-action-btn');
  const closeBtn = document.getElementById('close-toast-btn');
  const progressBar = document.getElementById('toast-progress-fill');

  let isDismissing = false;
  /** @type {number | null} */
  let autoDismissTimeout = null;
  /** @type {number | null} */
  let closeTimeout = null;
  /** @type {number | null} */
  let progressRafId = null;

  const DURATION = 5500; // 5.5 seconds
  let remainingTime = DURATION;
  let startTime = Date.now();
  let isPaused = false;

  function stopAnimations() {
    if (autoDismissTimeout !== null) {
      clearTimeout(autoDismissTimeout);
      autoDismissTimeout = null;
    }
    if (progressRafId !== null) {
      cancelAnimationFrame(progressRafId);
      progressRafId = null;
    }
  }

  function dismissToast() {
    if (isDismissing) return;
    isDismissing = true;
    stopAnimations();
    if (closeTimeout !== null) {
      clearTimeout(closeTimeout);
    }
    if (toastCard) {
      toastCard.classList.add('dismissing');
    }
    closeTimeout = win.setTimeout(() => {
      closeTimeout = null;
      win.appAPI.closeWindow();
    }, 200);
  }

  function updateProgressFrame() {
    if (isPaused || isDismissing) return;
    const elapsed = Date.now() - startTime;
    const currentRemaining = Math.max(0, remainingTime - elapsed);
    const scale = Math.max(0, Math.min(1, currentRemaining / DURATION));
    if (progressBar) {
      progressBar.style.transform = `scaleX(${scale})`;
    }
    if (currentRemaining <= 0) {
      dismissToast();
      return;
    }
    progressRafId = requestAnimationFrame(updateProgressFrame);
  }

  function startCountdown() {
    isPaused = false;
    startTime = Date.now();
    stopAnimations();
    autoDismissTimeout = win.setTimeout(dismissToast, remainingTime);
    progressRafId = requestAnimationFrame(updateProgressFrame);
  }

  function pauseCountdown() {
    if (isPaused || isDismissing) return;
    isPaused = true;
    const elapsed = Date.now() - startTime;
    remainingTime = Math.max(1000, remainingTime - elapsed);
    stopAnimations();
  }

  /** @param {FinishedStepPayload | null | undefined} step */
  function renderNotification(step) {
    if (!step) return;
    isDismissing = false;
    if (closeTimeout !== null) {
      clearTimeout(closeTimeout);
      closeTimeout = null;
    }

    if (toastCard) {
      toastCard.classList.remove('dismissing');
    }

    const isTask = step.type === 'task';

    if (isTask) {
      if (toastIcon) toastIcon.textContent = '🎯';
      if (toastBadge) {
        toastBadge.textContent = 'TASK COMPLETE';
        toastBadge.classList.remove('break-mode');
      }
      if (toastCard) toastCard.classList.remove('break-mode');
      if (okBtn) okBtn.classList.remove('break-btn');
      if (finishedTitle) finishedTitle.textContent = step.label || 'Task complete';
      if (finishedMessage) {
        finishedMessage.textContent = 'Block finished. Take a breath or start your break!';
      }
    } else {
      if (toastIcon) toastIcon.textContent = '☕';
      if (toastBadge) {
        toastBadge.textContent = 'BREAK COMPLETE';
        toastBadge.classList.add('break-mode');
      }
      if (toastCard) toastCard.classList.add('break-mode');
      if (okBtn) okBtn.classList.add('break-btn');
      if (finishedTitle) finishedTitle.textContent = step.label || 'Break complete';
      if (finishedMessage) {
        finishedMessage.textContent = 'Break finished. Ready for your next focus session!';
      }
    }

    remainingTime = DURATION;
    if (progressBar) {
      progressBar.style.transform = 'scaleX(1)';
    }
    startCountdown();
  }

  const unlistenNotificationData = win.appAPI.onNotificationData((step) => {
    renderNotification(step);
  });

  // Consume initial notification stored in Rust state when toast window first mounts
  win.appAPI
    .takePendingNotification()
    .then((step) => {
      if (step) {
        renderNotification(step);
      }
    })
    .catch(() => {});

  // Pause on hover so the user has time to read or interact
  if (toastCard) {
    toastCard.addEventListener('mouseenter', pauseCountdown);
    toastCard.addEventListener('mouseleave', startCountdown);
  }

  if (okBtn) okBtn.addEventListener('click', dismissToast);
  if (closeBtn) closeBtn.addEventListener('click', dismissToast);

  win.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
      dismissToast();
    }
  });

  win.addEventListener('beforeunload', () => {
    stopAnimations();
    if (closeTimeout !== null) {
      clearTimeout(closeTimeout);
      closeTimeout = null;
    }
    if (typeof unlistenNotificationData === 'function') {
      unlistenNotificationData();
    }
  });
})();
