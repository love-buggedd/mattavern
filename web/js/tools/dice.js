// Dice roller (any NdM+K notation) and coin flip.
import { esc } from "../util.js";

const QUICK = [4, 6, 8, 10, 12, 20, 100];

function rollNotation(text) {
  const m = text
    .replace(/\s+/g, "")
    .toLowerCase()
    .match(/^(\d{0,2})d(\d{1,4})([+-]\d{1,4})?$/);
  if (!m) return null;
  const count = Math.min(Math.max(Number(m[1] || 1), 1), 50);
  const sides = Math.min(Math.max(Number(m[2]), 2), 1000);
  const mod = Number(m[3] || 0);
  const rolls = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * sides));
  return {
    label: `${count}d${sides}${mod ? (mod > 0 ? "+" : "") + mod : ""}`,
    rolls,
    mod,
    total: rolls.reduce((a, b) => a + b, 0) + mod,
  };
}

export function mount(root) {
  root.innerHTML = `
    <div class="tool-stack">
      <div class="big-readout dice-readout" aria-live="polite"><span class="readout-main">–</span><span class="readout-sub">Pick a die or type a roll</span></div>
      <div class="chips dice-quick">
        ${QUICK.map((s) => `<button class="chip" data-roll="1d${s}">d${s}</button>`).join("")}
        <button class="chip chip-accent" data-coin>Flip a coin</button>
      </div>
      <form class="inline-form dice-form">
        <input class="text-input" value="2d6" placeholder="e.g. 3d6+2" aria-label="Dice notation">
        <button class="btn btn-primary" type="submit">Roll</button>
      </form>
      <div class="history"><p class="history-title">History</p><ol class="dice-history"></ol></div>
    </div>`;

  const main = root.querySelector(".readout-main");
  const sub = root.querySelector(".readout-sub");
  const hist = root.querySelector(".dice-history");
  const input = root.querySelector(".text-input");

  function show(big, small, log) {
    main.textContent = big;
    sub.textContent = small;
    const readout = root.querySelector(".dice-readout");
    readout.classList.remove("pop");
    void readout.offsetWidth;
    readout.classList.add("pop");
    const li = document.createElement("li");
    li.innerHTML = log;
    hist.prepend(li);
    while (hist.children.length > 20) hist.lastChild.remove();
  }

  function roll(text) {
    const r = rollNotation(text);
    if (!r) {
      sub.textContent = "Use a roll like 2d6, d20 or 4d8+3";
      return;
    }
    const detail =
      r.rolls.length > 1 || r.mod
        ? `${r.rolls.join(" + ")}${r.mod ? ` ${r.mod > 0 ? "+" : "−"} ${Math.abs(r.mod)}` : ""}`
        : r.label;
    show(String(r.total), detail, `<b>${esc(r.label)}</b> → ${r.total}`);
  }

  root
    .querySelectorAll("[data-roll]")
    .forEach((b) => b.addEventListener("click", () => roll(b.dataset.roll)));
  root.querySelector("[data-coin]").addEventListener("click", () => {
    const side = Math.random() < 0.5 ? "Heads" : "Tails";
    show(side, "Coin flip", `<b>Coin</b> → ${side}`);
  });
  root.querySelector(".dice-form").addEventListener("submit", (e) => {
    e.preventDefault();
    roll(input.value);
  });
}
