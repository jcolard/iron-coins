import { vibrate } from './fx.js';

const TIMER_STORAGE_KEY = 'ironcoins_timer_v1';
const DURATION_MS = 80_000;
const RING_CIRCUMFERENCE = 2 * Math.PI * 15; // r=15 -> ~94.25

/**
 * Persistent 80s Rest Timer resilient to screen lock / sleep mode.
 * Uses absolute epoch targetEndTime saved in localStorage + visibilitychange resync + Web Audio chime.
 */
export function initRestTimer({ pillEl, valueEl, ringEl, stopBtnEl, onToast }) {
  let targetEndTime = loadTargetEndTime();
  let tickInterval = null;
  let audioCtx = null;
  let wakeLock = null;

  ringEl.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;

  function loadTargetEndTime() {
    try {
      const raw = localStorage.getItem(TIMER_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Number.isFinite(parsed.targetEndTime) ? parsed.targetEndTime : null;
    } catch {
      return null;
    }
  }

  function saveTargetEndTime(ts) {
    try {
      localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify({ targetEndTime: ts }));
    } catch {
      // Ignore storage failures
    }
  }

  function unlockAudio() {
    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      if (!audioCtx) {
        audioCtx = new AudioContextCtor();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
    } catch {
      // Ignore if audio API unavailable
    }
  }

  function playTimerFinishedBeep() {
    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      if (!audioCtx) audioCtx = new AudioContextCtor();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;
      const notes = [
        { freq: 880, start: 0, dur: 0.14 },
        { freq: 1174.66, start: 0.18, dur: 0.14 },
        { freq: 1318.51, start: 0.36, dur: 0.28 }
      ];

      for (const n of notes) {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freq, now + n.start);

        gain.gain.setValueAtTime(0.0001, now + n.start);
        gain.gain.exponentialRampToValueAtTime(0.28, now + n.start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);

        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + n.start);
        osc.stop(now + n.start + n.dur + 0.02);
      }
    } catch {
      // Ignore audio errors
    }
  }

  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator && !wakeLock && !document.hidden) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => {
          wakeLock = null;
        });
      }
    } catch {
      // Wake Lock is best-effort only
    }
  }

  function releaseWakeLock() {
    try {
      if (wakeLock) {
        wakeLock.release();
        wakeLock = null;
      }
    } catch {
      wakeLock = null;
    }
  }

  function renderIdle() {
    valueEl.textContent = '80s';
    ringEl.style.strokeDashoffset = '0';
    pillEl.classList.remove('running', 'warning');
    stopBtnEl.hidden = true;
  }

  function triggerFinished() {
    targetEndTime = null;
    saveTargetEndTime(null);
    stopTicking();
    releaseWakeLock();

    playTimerFinishedBeep();
    vibrate([180, 90, 180, 90, 280]);

    pillEl.classList.remove('running', 'warning');
    pillEl.classList.add('done-flash');
    valueEl.textContent = 'GO!';
    ringEl.style.strokeDashoffset = `${RING_CIRCUMFERENCE}`;
    stopBtnEl.hidden = true;

    if (typeof onToast === 'function') {
      onToast('Repos terminé (80s) — C\'est reparti !');
    }

    setTimeout(() => {
      pillEl.classList.remove('done-flash');
      if (!targetEndTime) renderIdle();
    }, 1800);
  }

  function sync() {
    if (!targetEndTime) {
      renderIdle();
      return;
    }
    const remainingMs = targetEndTime - Date.now();
    if (remainingMs <= 0) {
      triggerFinished();
      return;
    }

    const remainingSec = Math.ceil(remainingMs / 1000);
    const progress = Math.max(0, Math.min(1, remainingMs / DURATION_MS));
    const offset = RING_CIRCUMFERENCE * (1 - progress);

    valueEl.textContent = `${remainingSec}s`;
    ringEl.style.strokeDashoffset = `${offset.toFixed(2)}`;
    pillEl.classList.add('running');
    pillEl.classList.toggle('warning', remainingSec <= 10);
    stopBtnEl.hidden = false;
  }

  function startTicking() {
    if (tickInterval) return;
    tickInterval = setInterval(sync, 200);
  }

  function stopTicking() {
    if (tickInterval) {
      clearInterval(tickInterval);
      tickInterval = null;
    }
  }

  function startOrReset() {
    unlockAudio();
    vibrate(15);
    pillEl.classList.remove('done-flash');
    targetEndTime = Date.now() + DURATION_MS;
    saveTargetEndTime(targetEndTime);
    sync();
    startTicking();
    requestWakeLock();
  }

  function cancel() {
    vibrate(10);
    targetEndTime = null;
    saveTargetEndTime(null);
    stopTicking();
    releaseWakeLock();
    pillEl.classList.remove('done-flash');
    renderIdle();
  }

  pillEl.addEventListener('click', startOrReset);
  stopBtnEl.addEventListener('click', cancel);

  // Instant resync when waking phone from sleep or switching back to PWA
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && targetEndTime) {
      sync();
      if (targetEndTime) requestWakeLock();
    }
  });
  window.addEventListener('focus', () => {
    if (targetEndTime) sync();
  });

  // Restore running timer across page reloads
  if (targetEndTime) {
    if (targetEndTime <= Date.now()) {
      // Timer expired while app was closed: reset cleanly without stale alarm
      targetEndTime = null;
      saveTargetEndTime(null);
      renderIdle();
    } else {
      sync();
      startTicking();
    }
  } else {
    renderIdle();
  }

  return { startOrReset, cancel, sync };
}
