// Search overlay: a glass search bar floating above a results window,
// centred on a darkened, blurred page.
//
// Ranking: every item gets the best score across its fields.
//   exact name                       1000
//   name starts with the query        900
//   a word in the name starts with it 800 (earlier words score higher)
//   acronym of the name starts with it 700 ("hk" -> Hollow Knight)
//   every query word prefixes a name word 650 ("gun red" -> Gun Mayhem Redux)
//   substring of the name              600
//   the same, against aliases and tags, at 85% of the score
//   substring of the description       250
//   typo-tolerant match (Fuse.js)     up to 400, scaled by how close it is
//     (only near-certain typos once something matches outright)
// Ties break toward higher-rated, then shorter, names.
import Fuse from "fuse.js";
import { GAMES, CATEGORIES } from "./registry.js";
import { ratingOf, recentIds } from "./game-data.js";
import { artHtml, subtitleOf } from "./cards.js";
import { TOOLS } from "./tools/index.js";
import { esc, icon, normalize } from "./util.js";

function words(s) {
  return normalize(s).split(" ").filter(Boolean);
}

function textScore(q, qWords, text) {
  const t = normalize(text);
  if (!t) return 0;
  if (t === q) return 1000;
  if (t.startsWith(q)) return 900;
  const tw = t.split(" ");
  const wi = tw.findIndex((w) => w.startsWith(q));
  if (wi >= 0) return 800 - Math.min(wi, 5) * 10;
  const acronym = tw.map((w) => w[0]).join("");
  if (q.length >= 2 && acronym.startsWith(q.replace(/ /g, ""))) return 700;
  if (qWords.length > 1 && qWords.every((qw) => tw.some((w) => w.startsWith(qw)))) return 650;
  if (t.includes(q)) return 600;
  return 0;
}

function buildIndex(navigate) {
  const items = [];
  for (const g of GAMES) {
    items.push({
      kind: "game",
      id: g.id,
      name: g.name,
      alt: [...g.aliases, ...g.tags, g.system || ""].filter(Boolean),
      desc: g.description || "",
      sub: subtitleOf(g),
      game: g,
      run: () => navigate(g.category, g.id),
    });
  }
  for (const t of TOOLS) {
    items.push({
      kind: "tool",
      id: `tool:${t.id}`,
      name: t.name,
      alt: t.keywords || [],
      desc: t.desc,
      sub: "Tool",
      icon: t.icon,
      run: () => navigate("tools", t.id),
    });
  }
  const pages = [
    ...Object.entries(CATEGORIES).map(([id, c]) => ({ id, name: c.label, desc: c.blurb, icon: id })),
    { id: "tools", name: "Tools", desc: "Wheel, dice, timers and more", icon: "tools" },
    {
      id: "chat",
      name: "Chat",
      desc: "Universal chat and direct messages",
      icon: "chat",
      alt: ["messages", "dm"],
    },
    {
      id: "profile",
      name: "Profile",
      desc: "Edit your picture, name and bio",
      icon: "user",
      alt: ["settings", "account"],
    },
  ];
  for (const p of pages) {
    items.push({
      kind: "page",
      id: `page:${p.id}`,
      name: p.name,
      alt: p.alt || [],
      desc: p.desc,
      sub: "Page",
      icon: p.icon,
      run: () => navigate(p.id),
    });
  }
  return items;
}

export function initSearch(navigate) {
  const items = buildIndex(navigate);
  const fuse = new Fuse(items, {
    keys: [
      { name: "name", weight: 3 },
      { name: "alt", weight: 2 },
    ],
    includeScore: true,
    ignoreLocation: true,
    threshold: 0.34,
    minMatchCharLength: 2,
  });

  function rank(query) {
    const q = normalize(query);
    if (!q) return null;
    const qWords = q.split(" ");
    const scores = new Map();
    for (const it of items) {
      let s = textScore(q, qWords, it.name);
      for (const a of it.alt) s = Math.max(s, textScore(q, qWords, a) * 0.85);
      if (!s && q.length >= 3 && normalize(it.desc).includes(q)) s = 250;
      if (s) scores.set(it, s);
    }
    // Typo tolerance. When something already matches properly, only keep
    // near-certain fuzzy hits so the list doesn't fill with noise.
    const strong = [...scores.values()].some((s) => s >= 600);
    for (const r of fuse.search(q)) {
      if (strong && r.score > 0.12) continue;
      const s = Math.round(400 * (1 - r.score));
      if (s > (scores.get(r.item) || 0)) scores.set(r.item, s);
    }
    return [...scores.entries()]
      .sort(
        ([a, sa], [b, sb]) =>
          sb - sa ||
          (b.game ? ratingOf(b.id).avg : 0) - (a.game ? ratingOf(a.id).avg : 0) ||
          a.name.length - b.name.length,
      )
      .map(([it]) => it);
  }

  // ---- DOM ----
  const overlay = document.createElement("div");
  overlay.id = "search-overlay";
  overlay.innerHTML = `
    <div class="search-stack" role="dialog" aria-modal="true" aria-label="Search">
      <label class="search-glass">
        ${icon("search", 22)}
        <input type="text" placeholder="Search games, tools and pages..." autocomplete="off" spellcheck="false" aria-controls="search-results">
        <kbd>Esc</kbd>
      </label>
      <div class="search-window">
        <div id="search-results" role="listbox"></div>
        <div class="search-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  const input = overlay.querySelector("input");
  const results = overlay.querySelector("#search-results");
  let shown = [];
  let active = 0;

  function rowHtml(it, i) {
    const art = it.game
      ? artHtml(it.game, "game-art sr-art")
      : `<div class="sr-art sr-icon">${icon(it.icon || "arrow", 20)}</div>`;
    return `
      <button class="sr-row${i === active ? " active" : ""}" role="option" data-i="${i}" aria-selected="${i === active}">
        ${art}
        <span class="sr-text">
          <span class="sr-name">${esc(it.name)}</span>
          <span class="sr-desc">${esc(it.desc)}</span>
        </span>
        <span class="sr-kind">${esc(it.sub)}</span>
      </button>`;
  }

  function render() {
    const query = input.value;
    const ranked = rank(query);
    let html = "";
    if (ranked === null) {
      // No query yet: recent games, then pages.
      const recent = recentIds()
        .map((id) => items.find((it) => it.id === id))
        .filter(Boolean)
        .slice(0, 5);
      const pages = items.filter((it) => it.kind === "page");
      shown = [...recent, ...pages];
      if (recent.length) html += `<p class="sr-group">Recently played</p>`;
      html += recent.map((it, i) => rowHtml(it, i)).join("");
      html += `<p class="sr-group">Jump to</p>`;
      html += pages.map((it, i) => rowHtml(it, recent.length + i)).join("");
    } else if (ranked.length === 0) {
      shown = [];
      html = `<div class="sr-empty">${icon("search", 28)}<p>Nothing matches “${esc(query.trim())}”.</p></div>`;
    } else {
      shown = ranked.slice(0, 50);
      html =
        `<p class="sr-group">${ranked.length} result${ranked.length > 1 ? "s" : ""}</p>` +
        shown.map((it, i) => rowHtml(it, i)).join("");
    }
    results.innerHTML = html;
  }

  function setActive(i) {
    if (!shown.length) return;
    active = (i + shown.length) % shown.length;
    results.querySelectorAll(".sr-row").forEach((r) => {
      const on = Number(r.dataset.i) === active;
      r.classList.toggle("active", on);
      r.setAttribute("aria-selected", String(on));
      if (on) r.scrollIntoView({ block: "nearest" });
    });
  }

  function choose(i) {
    const it = shown[i];
    if (!it) return;
    close();
    it.run();
  }

  let lastFocus = null;
  function open() {
    if (overlay.classList.contains("open")) return;
    lastFocus = document.activeElement;
    overlay.classList.add("open");
    document.body.classList.add("modal-open");
    input.value = "";
    active = 0;
    render();
    results.scrollTop = 0;
    requestAnimationFrame(() => input.focus());
  }

  function close() {
    overlay.classList.remove("open");
    if (!document.querySelector(".modal-overlay.open")) document.body.classList.remove("modal-open");
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  input.addEventListener("input", () => {
    active = 0;
    render();
    results.scrollTop = 0;
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(active + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(active - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(active);
    }
  });
  results.addEventListener("click", (e) => {
    const row = e.target.closest(".sr-row");
    if (row) choose(Number(row.dataset.i));
  });
  results.addEventListener("mousemove", (e) => {
    const row = e.target.closest(".sr-row");
    if (row && Number(row.dataset.i) !== active) setActive(Number(row.dataset.i));
  });
  overlay.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".search-glass, .search-window")) close();
  });

  function onKey(e) {
    const typing =
      /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) ||
      document.activeElement?.isContentEditable;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      overlay.classList.contains("open") ? close() : open();
    } else if (e.key === "/" && !typing && !overlay.classList.contains("open")) {
      e.preventDefault();
      open();
    } else if (e.key === "Escape" && overlay.classList.contains("open")) {
      e.stopPropagation();
      close();
    }
  }
  document.addEventListener("keydown", onKey, true);

  return {
    open,
    close,
    destroy() {
      document.removeEventListener("keydown", onKey, true);
      overlay.remove();
    },
    rank, // exposed for testing
  };
}
