// Split a list of names into teams, or pick a few at random.
import { esc, store, save } from "../util.js";

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function mount(root) {
  root.innerHTML = `
    <div class="tool-split">
      <label class="field">
        <span>Names <small>one per line</small></span>
        <textarea class="text-input teams-names" rows="10" spellcheck="false"></textarea>
      </label>
      <div class="tool-stack">
        <div class="field-row">
          <label class="field"><span>Teams</span><input class="text-input teams-n" type="number" value="2" min="2" max="20"></label>
          <label class="field"><span>Pick</span><input class="text-input pick-n" type="number" value="1" min="1" max="50"></label>
        </div>
        <div class="btn-row">
          <button class="btn btn-primary teams-go">Make teams</button>
          <button class="btn btn-ghost pick-go">Pick at random</button>
        </div>
        <div class="teams-out" aria-live="polite"></div>
      </div>
    </div>`;

  const names = root.querySelector(".teams-names");
  const out = root.querySelector(".teams-out");
  names.value = store("teams", "Matt\nJesse\nAlex\nSam");
  names.addEventListener("input", () => save("teams", names.value));
  const list = () =>
    names.value
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

  root.querySelector(".teams-go").addEventListener("click", () => {
    const people = shuffle(list());
    const n = Math.min(
      Math.max(2, Number(root.querySelector(".teams-n").value) || 2),
      Math.max(2, people.length),
    );
    const teams = Array.from({ length: n }, () => []);
    people.forEach((p, i) => teams[i % n].push(p));
    out.innerHTML = `<div class="team-grid">${teams
      .map(
        (t, i) =>
          `<div class="team"><p class="team-name">Team ${i + 1}</p>${t.map((p) => `<p>${esc(p)}</p>`).join("") || "<p class=muted>Nobody</p>"}</div>`,
      )
      .join("")}</div>`;
  });

  root.querySelector(".pick-go").addEventListener("click", () => {
    const people = shuffle(list());
    const n = Math.min(Math.max(1, Number(root.querySelector(".pick-n").value) || 1), people.length);
    out.innerHTML = people.length
      ? `<div class="picked">${people
          .slice(0, n)
          .map((p) => `<span class="pill">${esc(p)}</span>`)
          .join("")}</div>`
      : `<p class="muted">Add some names first.</p>`;
  });
}
