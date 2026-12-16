// Scratchpad that saves to this browser as you type.
import { store, save } from "../util.js";

export function mount(root) {
  root.innerHTML = `
    <div class="tool-stack notes-tool">
      <textarea class="text-input notes-area" placeholder="Jot anything down. It stays in this browser." spellcheck="true"></textarea>
      <div class="notes-bar">
        <span class="notes-count muted"></span>
        <span class="notes-saved muted"></span>
        <span class="spacer"></span>
        <button class="btn btn-ghost notes-copy">Copy</button>
        <button class="btn btn-ghost notes-clear">Clear</button>
      </div>
    </div>`;
  const area = root.querySelector(".notes-area");
  const count = root.querySelector(".notes-count");
  const saved = root.querySelector(".notes-saved");
  let timer = 0;

  function counts() {
    const t = area.value;
    const words = t.trim() ? t.trim().split(/\s+/).length : 0;
    count.textContent = `${words} word${words === 1 ? "" : "s"} · ${t.length} characters`;
  }

  area.value = store("notes", "");
  counts();
  area.addEventListener("input", () => {
    counts();
    saved.textContent = "Saving...";
    clearTimeout(timer);
    timer = setTimeout(() => {
      save("notes", area.value);
      saved.textContent = "Saved";
    }, 300);
  });
  root.querySelector(".notes-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(area.value);
      saved.textContent = "Copied";
    } catch {
      area.select();
    }
  });
  root.querySelector(".notes-clear").addEventListener("click", () => {
    if (!area.value || area.dataset.confirm === "1") {
      area.value = "";
      area.dataset.confirm = "";
      save("notes", "");
      counts();
      root.querySelector(".notes-clear").textContent = "Clear";
      return;
    }
    area.dataset.confirm = "1";
    root.querySelector(".notes-clear").textContent = "Click again to clear";
    setTimeout(() => {
      area.dataset.confirm = "";
      root.querySelector(".notes-clear").textContent = "Clear";
    }, 2500);
  });
}
