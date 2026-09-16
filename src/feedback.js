// Called only around a successful user tap, never from render/load/sync.
export function crossedTarget(before, after, target) {
  return (
    Number.isInteger(target) && target > 0 && before < target && after >= target
  );
}

export function createFeedback({
  settings,
  audioFactory = () => {
    const Audio = window.AudioContext || window.webkitAudioContext;
    return Audio ? new Audio() : null;
  },
  vibrate = (pattern) => navigator.vibrate?.(pattern),
} = {}) {
  let audio,
    master,
    ready,
    tapSequence = 0;
  const voices = new Set();
  // Invoke synchronously in click/change handlers, before storage awaits.
  function unlock(enabled = settings().sound) {
    if (!enabled) {
      if (master) master.gain.value = 0;
      return;
    }
    try {
      if (!audio || audio.state === "closed") {
        audio = audioFactory();
        if (!audio) return;
        master = audio.createGain();
        master.gain.value = 0.7;
        master.connect(audio.destination);
      }
      master.gain.value = 0.7;
      if (audio.state !== "running") {
        ready = Promise.resolve(audio.resume()).catch(() => {});
      } else ready = Promise.resolve();
    } catch {
      // Unsupported/blocked audio must never prevent counting.
    }
  }
  function tone(frequency, delay, duration, peak) {
    // Bound summed peaks below 1 even during rapid taps + a chime.
    if (voices.size >= 8) return;
    const osc = audio.createOscillator(),
      gain = audio.createGain();
    const start = audio.currentTime + delay;
    osc.type = "sine";
    osc.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(master);
    voices.add(osc);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
      voices.delete(osc);
    };
    osc.start(start);
    osc.stop(start + duration + 0.01);
  }
  function play(completion, sequence) {
    try {
      if (!settings().sound || audio?.state !== "running") return;
      if (completion) {
        // Reserve the whole chord even on a rapid undo/re-crossing. Retire
        // oldest voices instead of silently dropping completion notes.
        while (voices.size > 5) {
          const oldest = voices.values().next().value;
          oldest.stop();
          voices.delete(oldest);
        }
        // A soft ascending major chord, distinct from the single tap.
        for (const [i, hz] of [659.25, 830.61, 987.77].entries())
          tone(hz, i * 0.085, 0.32, 0.14);
      } else if (sequence === tapSequence && voices.size < 4) {
        tone(740, 0, 0.095, 0.16);
      }
    } catch {
      // Audio support is optional.
    }
  }
  function haptic(pattern) {
    try {
      if (settings().vibration) vibrate(pattern);
    } catch {
      // Some browsers expose vibration but disallow it.
    }
  }
  return {
    unlock,
    tap() {
      const sequence = ++tapSequence;
      unlock();
      haptic(12);
      if (settings().sound)
        void Promise.resolve(ready).then(() => play(false, sequence));
    },
    target() {
      haptic([22, 40, 28]);
      if (settings().sound) void Promise.resolve(ready).then(() => play(true));
    },
  };
}

export function createCelebration(host, motion) {
  let layer, timer;
  function clear() {
    clearTimeout(timer);
    layer?.remove();
    layer = null;
  }
  const onMotion = () => {
    if (motion.matches) clear();
  };
  motion.addEventListener("change", onMotion);
  return {
    clear,
    burst() {
      clear();
      if (motion.matches) return;
      layer = host.ownerDocument.createElement("div");
      layer.className = "target-confetti";
      layer.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 32; i++) {
        const piece = host.ownerDocument.createElement("i");
        const angle = (i / 32) * Math.PI * 2;
        const radius = Math.min(host.clientWidth * 0.62, 180);
        piece.style.setProperty(
          "--x",
          `${Math.cos(angle) * radius * (0.75 + (i % 3) * 0.12)}px`,
        );
        piece.style.setProperty("--y", `${Math.sin(angle) * radius * 0.8}px`);
        piece.style.setProperty("--spin", `${i % 2 ? 260 : -260}deg`);
        piece.style.setProperty("--delay", `${(i % 4) * 20}ms`);
        layer.append(piece);
      }
      host.append(layer);
      timer = setTimeout(clear, 1700);
    },
    destroy() {
      clear();
      motion.removeEventListener("change", onMotion);
    },
  };
}
