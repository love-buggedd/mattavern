// Stopwatch with laps, and a countdown timer that beeps when done.
function fmt(ms, tenths = true) {
  const neg = ms < 0;
  ms = Math.abs(ms);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const t = Math.floor((ms % 1000) / 100);
  const pad = (n) => String(n).padStart(2, "0");
  return `${neg ? "-" : ""}${h ? h + ":" : ""}${pad(m)}:${pad(s)}${tenths ? "." + t : ""}`;
}

function beep() {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25, 0.5].forEach((at) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.2, ac.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + at + 0.2);
      o.connect(g).connect(ac.destination);
      o.start(ac.currentTime + at);
      o.stop(ac.currentTime + at + 0.2);
    });
  } catch {
    /* no audio available */
  }
}

export function mount(root) {
  root.innerHTML = `
    <div class="tool-stack">
      <div class="chips timer-mode" role="tablist">
        <button class="chip active" data-mode="watch">Stopwatch</button>
        <button class="chip" data-mode="count">Countdown</button>
      </div>
      <div class="big-readout timer-readout"><span class="readout-main mono">00:00.0</span><span class="readout-sub">&nbsp;</span></div>
      <div class="count-setup" hidden>
        <div class="field-row">
          <label class="field"><span>Minutes</span><input class="text-input cd-min" type="number" min="0" value="5"></label>
          <label class="field"><span>Seconds</span><input class="text-input cd-sec" type="number" min="0" max="59" value="0"></label>
        </div>
        <div class="chips">${[1, 3, 5, 10, 15, 30].map((m) => `<button class="chip" data-preset="${m}">${m} min</button>`).join("")}</div>
      </div>
      <div class="btn-row">
        <button class="btn btn-primary t-start">Start</button>
        <button class="btn btn-ghost t-lap">Lap</button>
        <button class="btn btn-ghost t-reset">Reset</button>
      </div>
      <ol class="laps"></ol>
    </div>`;

  const q = (s) => root.querySelector(s);
  const main = q(".readout-main");
  const sub = q(".readout-sub");
  let mode = "watch";
  let running = false;
  let startAt = 0;
  let carried = 0; // elapsed ms before the current run
  let target = 0; // countdown length
  let raf = 0;
  let done = false;

  const elapsed = () => carried + (running ? performance.now() - startAt : 0);

  function paint() {
    if (mode === "watch") {
      main.textContent = fmt(elapsed());
    } else {
      const left = target - elapsed();
      if (left <= 0 && running && !done) {
        done = true;
        stop();
        carried = target;
        sub.textContent = "Time's up!";
        root.querySelector(".timer-readout").classList.add("alarm");
        beep();
      }
      main.textContent = fmt(Math.max(0, target - elapsed()), false);
    }
  }

  function loop() {
    paint();
    if (running) raf = requestAnimationFrame(loop);
  }

  function start() {
    if (mode === "count") {
      if (!target || elapsed() >= target) {
        target = (Number(q(".cd-min").value) || 0) * 60000 + (Number(q(".cd-sec").value) || 0) * 1000;
        carried = 0;
      }
      if (!target) return;
      done = false;
      root.querySelector(".timer-readout").classList.remove("alarm");
      sub.innerHTML = "&nbsp;";
    }
    running = true;
    startAt = performance.now();
    q(".t-start").textContent = "Pause";
    loop();
  }

  function stop() {
    carried = elapsed();
    running = false;
    cancelAnimationFrame(raf);
    q(".t-start").textContent = "Start";
  }

  function reset() {
    stop();
    carried = 0;
    target = 0;
    done = false;
    q(".laps").innerHTML = "";
    sub.innerHTML = "&nbsp;";
    root.querySelector(".timer-readout").classList.remove("alarm");
    if (mode === "count") {
      target = (Number(q(".cd-min").value) || 0) * 60000 + (Number(q(".cd-sec").value) || 0) * 1000;
    }
    paint();
  }

  q(".t-start").addEventListener("click", () => (running ? stop() : start()));
  q(".t-reset").addEventListener("click", reset);
  q(".t-lap").addEventListener("click", () => {
    if (mode !== "watch" || !elapsed()) return;
    const li = document.createElement("li");
    li.textContent = fmt(elapsed());
    q(".laps").prepend(li);
  });
  root.querySelectorAll("[data-mode]").forEach((b) =>
    b.addEventListener("click", () => {
      mode = b.dataset.mode;
      root.querySelectorAll("[data-mode]").forEach((x) => x.classList.toggle("active", x === b));
      q(".count-setup").hidden = mode !== "count";
      q(".t-lap").hidden = mode !== "watch";
      reset();
    }),
  );
  root.querySelectorAll("[data-preset]").forEach((b) =>
    b.addEventListener("click", () => {
      q(".cd-min").value = b.dataset.preset;
      q(".cd-sec").value = 0;
      reset();
    }),
  );
  [".cd-min", ".cd-sec"].forEach((s) => q(s).addEventListener("input", () => !running && reset()));
  paint();
}
