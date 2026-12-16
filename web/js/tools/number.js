// Random number generator with ranges, counts and no-repeat draws.
export function mount(root) {
  root.innerHTML = `
    <div class="tool-stack">
      <div class="big-readout num-readout" aria-live="polite"><span class="readout-main">–</span><span class="readout-sub">&nbsp;</span></div>
      <div class="field-row">
        <label class="field"><span>Min</span><input class="text-input" type="number" data-k="min" value="1"></label>
        <label class="field"><span>Max</span><input class="text-input" type="number" data-k="max" value="100"></label>
        <label class="field"><span>How many</span><input class="text-input" type="number" data-k="count" value="1" min="1" max="500"></label>
      </div>
      <label class="check"><input type="checkbox" data-k="unique" checked> No repeats</label>
      <label class="check"><input type="checkbox" data-k="sort"> Sort results</label>
      <button class="btn btn-primary num-go">Generate</button>
    </div>`;

  const val = (k) => root.querySelector(`[data-k="${k}"]`);
  const main = root.querySelector(".readout-main");
  const sub = root.querySelector(".readout-sub");

  root.querySelector(".num-go").addEventListener("click", () => {
    let min = Math.ceil(Number(val("min").value));
    let max = Math.floor(Number(val("max").value));
    if (!Number.isFinite(min) || !Number.isFinite(max)) return;
    if (min > max) [min, max] = [max, min];
    const span = max - min + 1;
    let count = Math.min(Math.max(1, Number(val("count").value) || 1), 500);
    const unique = val("unique").checked;
    if (unique && count > span) count = span;
    const out = [];
    const seen = new Set();
    while (out.length < count) {
      const n = min + Math.floor(Math.random() * span);
      if (unique && seen.has(n)) continue;
      seen.add(n);
      out.push(n);
    }
    if (val("sort").checked) out.sort((a, b) => a - b);
    main.textContent = out.length === 1 ? String(out[0]) : out.join(", ");
    main.classList.toggle("small", out.length > 1);
    sub.textContent = `${count} number${count > 1 ? "s" : ""} from ${min} to ${max}${unique ? ", no repeats" : ""}`;
    const readout = root.querySelector(".num-readout");
    readout.classList.remove("pop");
    void readout.offsetWidth;
    readout.classList.add("pop");
  });
}
