const toastCard = document.getElementById('toast-card');
const toastIcon = document.getElementById('toast-icon');
const toastBadge = document.getElementById('toast-badge');
const finishedTitle = document.getElementById('finished-title');
const finishedMessage = document.getElementById('finished-message');
const okBtn = document.getElementById('ok-action-btn');
const closeBtn = document.getElementById('close-toast-btn');
const progressBar = document.getElementById('toast-progress-fill');

let isDismissing = false;
let autoDismissTimeout = null;
let progressInterval = null;
const DURATION = 5500; // 5.5 seconds
let remainingTime = DURATION;
let startTime = Date.now();

function dismissToast() {
  if (isDismissing) return;
  isDismissing = true;
  clearTimeout(autoDismissTimeout);
  clearInterval(progressInterval);
  if (toastCard) {
    toastCard.classList.add('dismissing');
  }
  setTimeout(() => {
    window.close();
  }, 200);
}

function updateProgress() {
  const elapsed = Date.now() - startTime;
  const currentRemaining = Math.max(0, remainingTime - elapsed);
  const percent = (currentRemaining / DURATION) * 100;
  if (progressBar) {
    progressBar.style.width = `${percent}%`;
  }
  if (currentRemaining <= 0) {
    dismissToast();
  }
}

function startCountdown() {
  startTime = Date.now();
  clearTimeout(autoDismissTimeout);
  clearInterval(progressInterval);
  autoDismissTimeout = setTimeout(dismissToast, remainingTime);
  progressInterval = setInterval(updateProgress, 40);
}

function pauseCountdown() {
  const elapsed = Date.now() - startTime;
  remainingTime = Math.max(1000, remainingTime - elapsed);
  clearTimeout(autoDismissTimeout);
  clearInterval(progressInterval);
}

window.electronAPI.onNotificationData((step) => {
  if (!step) return;
  const isTask = step.type === 'task';

  if (isTask) {
    toastIcon.textContent = '🎯';
    toastBadge.textContent = 'TASK COMPLETE';
    toastBadge.classList.remove('break-mode');
    toastCard.classList.remove('break-mode');
    okBtn.classList.remove('break-btn');
    finishedTitle.textContent = step.label || 'Task complete';
    finishedMessage.textContent = 'Block finished. Take a breath or start your break!';
  } else {
    toastIcon.textContent = '☕';
    toastBadge.textContent = 'BREAK COMPLETE';
    toastBadge.classList.add('break-mode');
    toastCard.classList.add('break-mode');
    okBtn.classList.add('break-btn');
    finishedTitle.textContent = step.label || 'Break complete';
    finishedMessage.textContent = 'Break finished. Ready for your next focus session!';
  }

  // Reset and start countdown
  remainingTime = DURATION;
  if (progressBar) {
    progressBar.style.width = '100%';
  }
  startCountdown();
});

// Pause on hover so the user has time to read or interact
if (toastCard) {
  toastCard.addEventListener('mouseenter', () => {
    pauseCountdown();
  });

  toastCard.addEventListener('mouseleave', () => {
    startCountdown();
  });
}

okBtn.addEventListener('click', dismissToast);
if (closeBtn) {
  closeBtn.addEventListener('click', dismissToast);
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
    dismissToast();
  }
});
