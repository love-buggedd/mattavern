// Wheel picker. Options are edited as plain lines, so long lists stay tidy,
// and labels on the wheel are sized to their slice (or left off when a slice
// is too thin to read; the result still shows underneath).
import { gamesIn, CATEGORIES } from "../registry.js";
import { esc, store, save } from "../util.js";

const COLORS = ["#d24cff", "#7c3aed", "#4f8ef5", "#a040d8", "#5060f0", "#c040f0", "#3b82f6", "#9b30d8"];
const PRESETS = {
  yesno: ["Yes", "No"],
  food: ["Pizza", "Tacos", "Burgers", "Sushi", "Pasta", "Salad"],
};

// "Pizza x3" or "Pizza *3" gives Pizza three times the chance.
function parse(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^(.*?)\s*[x×*]\s*(\d{1,2})$/i);
      return m && m[1] ? { label: m[1], weight: Math.max(1, Number(m[2])) } : { label: line, weight: 1 };
    });
}

export function mount(root) {
  root.innerHTML = `
    <div class="wheel-tool">
      <div class="wheel-stage">
        <div class="wheel-wrap">
          <canvas class="wheel-canvas"></canvas>
          <div class="wheel-pointer"></div>
          <button class="wheel-hub" title="Spin">SPIN</button>
        </div>
        <p class="wheel-result" aria-live="polite">&nbsp;</p>
        <p class="wheel-hint"></p>
      </div>
      <div class="wheel-side">
        <label class="field">
          <span>Options <small>one per line, add x3 for triple odds</small></span>
          <textarea class="wheel-input" rows="10" spellcheck="false"></textarea>
        </label>
        <div class="chips wheel-presets">
          ${Object.entries(CATEGORIES)
            .filter(([id]) => gamesIn(id).length)
            .map(([id, c]) => `<button class="chip" data-preset="cat:${id}">${esc(c.label)} tab</button>`)
            .join("")}
          <button class="chip" data-preset="yesno">Yes / No</button>
          <button class="chip" data-preset="food">Food</button>
          <button class="chip" data-preset="shuffle">Shuffle</button>
        </div>
        <label class="check"><input type="checkbox" class="wheel-remove"> Remove the winner after each spin</label>
        <button class="btn btn-primary wheel-spin">Spin the wheel</button>
      </div>
    </div>`;

  const canvas = root.querySelector(".wheel-canvas");
  const ctx = canvas.getContext("2d");
  const input = root.querySelector(".wheel-input");
  const resultEl = root.querySelector(".wheel-result");
  const hintEl = root.querySelector(".wheel-hint");
  const removeBox = root.querySelector(".wheel-remove");

  let items = [];
  let rotation = 0;
  let spinning = false;
  let size = 0;

  input.value = store("wheel", PRESETS.food.join("\n"));

  function segments() {
    const total = items.reduce((s, i) => s + i.weight, 0) || 1;
    let at = 0;
    return items.map((it, i) => {
      const angle = (it.weight / total) * Math.PI * 2;
      const seg = { ...it, start: at, angle, color: COLORS[i % COLORS.length] };
      at += angle;
      return seg;
    });
  }

  function fitLabel(text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + "…").width > maxWidth) t = t.slice(0, -1);
    return t + "…";
  }

  function draw() {
    if (!size) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = size / 2;
    const R = c - 6;
    const hub = R * 0.18;
    ctx.clearRect(0, 0, size, size);

    ctx.beginPath();
    ctx.arc(c, c, R + 4, 0, Math.PI * 2);
    ctx.fillStyle = "#0d0916";
    ctx.fill();

    if (!items.length) return;
    const segs = segments();
    let hidden = 0;
    for (const seg of segs) {
      const a0 = rotation + seg.start - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.arc(c, c, R, a0, a0 + seg.angle);
      ctx.closePath();
      ctx.fillStyle = seg.color;
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.3)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Label runs from the hub outward, sized to the slice's height at 60% radius.
      const sliceHeight = 2 * R * 0.6 * Math.sin(Math.min(seg.angle, Math.PI) / 2);
      const font = Math.min(18, sliceHeight * 0.62, R * 0.11);
      if (font < 9) {
        hidden++;
        continue;
      }
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(a0 + seg.angle / 2);
      ctx.font = `700 ${font}px "Ubuntu Mono", monospace`;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff";
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 3;
      ctx.fillText(fitLabel(seg.label, R - hub - 22), R - 12, 0);
      ctx.restore();
    }
    hintEl.textContent = hidden
      ? `${hidden} slice${hidden > 1 ? "s are" : " is"} too thin to label. The winner still shows above.`
      : "";
  }

  function resize() {
    const wrap = root.querySelector(".wheel-wrap");
    const s = Math.floor(wrap.clientWidth);
    if (!s) return;
    size = s;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = s * dpr;
    canvas.height = s * dpr;
    canvas.style.width = canvas.style.height = `${s}px`;
    draw();
  }

  function update() {
    items = parse(input.value);
    save("wheel", input.value);
    root.querySelector(".wheel-spin").disabled = items.length < 2;
    draw();
  }

  function spin() {
    if (spinning || items.length < 2) return;
    spinning = true;
    root.classList.add("spinning");
    resultEl.innerHTML = "&nbsp;";
    const segs = segments();
    const total = items.reduce((s, i) => s + i.weight, 0);
    let r = Math.random() * total;
    let winner = segs[segs.length - 1];
    for (const seg of segs) {
      r -= seg.weight;
      if (r < 0) {
        winner = seg;
        break;
      }
    }
    const target = winner.start + winner.angle * (0.15 + Math.random() * 0.7);
    const TAU = Math.PI * 2;
    const want = ((-target % TAU) + TAU) % TAU;
    const now = ((rotation % TAU) + TAU) % TAU;
    let delta = want - now;
    if (delta < 0.01) delta += TAU;
    const from = rotation;
    const to = rotation + delta + (5 + Math.floor(Math.random() * 3)) * TAU;
    const duration = 3800 + Math.random() * 1200;
    let t0 = null;
    const frame = (ts) => {
      t0 ??= ts;
      const t = Math.min((ts - t0) / duration, 1);
      rotation = from + (to - from) * (1 - Math.pow(1 - t, 4));
      draw();
      if (t < 1) return requestAnimationFrame(frame);
      spinning = false;
      root.classList.remove("spinning");
      resultEl.textContent = winner.label;
      resultEl.classList.remove("pop");
      void resultEl.offsetWidth;
      resultEl.classList.add("pop");
      if (removeBox.checked) {
        const lines = input.value.split("\n");
        const idx = lines.findIndex((l) => parse(l)[0]?.label === winner.label);
        if (idx >= 0) lines.splice(idx, 1);
        input.value = lines.join("\n");
        update();
      }
    };
    requestAnimationFrame(frame);
  }

  root.querySelectorAll("[data-preset]").forEach((b) =>
    b.addEventListener("click", () => {
      const p = b.dataset.preset;
      if (p === "shuffle") {
        const lines = input.value.split("\n").filter((l) => l.trim());
        for (let i = lines.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [lines[i], lines[j]] = [lines[j], lines[i]];
        }
        input.value = lines.join("\n");
      } else if (p.startsWith("cat:")) {
        input.value = gamesIn(p.slice(4))
          .map((g) => g.name)
          .join("\n");
      } else {
        input.value = PRESETS[p].join("\n");
      }
      update();
    }),
  );
  input.addEventListener("input", update);
  root.querySelector(".wheel-spin").addEventListener("click", spin);
  root.querySelector(".wheel-hub").addEventListener("click", spin);

  update();
  const ro = new ResizeObserver(resize);
  ro.observe(root.querySelector(".wheel-wrap"));
  resize();
}
