const blockTypeInputs = document.querySelectorAll('input[name="block-type"]');
const blockNameEl = document.getElementById('block-name');
const blockMinutesEl = document.getElementById('block-minutes');
const cancelBtn = document.getElementById('cancel-btn');
const saveBtn = document.getElementById('save-block-btn');
const closeBtn = document.getElementById('close-window-btn');

function getSelectedBlockType() {
  const selected = document.querySelector('input[name="block-type"]:checked');
  return selected ? selected.value : 'task';
}

saveBtn.addEventListener('click', () => {
  const type = getSelectedBlockType();
  const rawMins = parseInt(blockMinutesEl.value, 10);
  const duration = Math.max(1, Math.min(360, isNaN(rawMins) ? (type === 'task' ? 25 : 5) : rawMins));
  const block = {
    type,
    label: blockNameEl.value.trim() || (type === 'task' ? 'New task' : 'Break'),
    duration,
  };

  window.electronAPI.submitAddBlock(block);
});

cancelBtn.addEventListener('click', () => {
  window.close();
});

closeBtn.addEventListener('click', () => {
  window.close();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    saveBtn.click();
  } else if (e.key === 'Escape') {
    window.close();
  }
});
