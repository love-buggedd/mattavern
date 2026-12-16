// A game tab (Games, Gas, Groove): featured banner, "continue playing" row, full grid.
import { CATEGORIES, gamesIn, featuredIn, gameById } from "./registry.js";
import { ratingOf, onRatingsChange, recentIds } from "./game-data.js";
import { cardHtml, artHtml, refreshCardRatings } from "./cards.js";
import { initParticles } from "./particles.js";
import { esc, icon } from "./util.js";

const SORTS = {
  az: { label: "A–Z", fn: (a, b) => a.name.localeCompare(b.name) },
  rating: {
    label: "Top rated",
    fn: (a, b) => {
      const ra = ratingOf(a.id);
      const rb = ratingOf(b.id);
      return rb.avg - ra.avg || rb.count - ra.count || a.name.localeCompare(b.name);
    },
  },
  popular: {
    label: "Most rated",
    fn: (a, b) => ratingOf(b.id).count - ratingOf(a.id).count || a.name.localeCompare(b.name),
  },
};

const EMPTY_COPY = {
  groove: {
    title: "No emulators yet",
    text: "Groove is the home for emulation: PICO-8 carts, GameCube, GBA and friends. Add one to the registry with the category groove and it shows up here.",
  },
};

function heroHtml(game, category) {
  const cat = CATEGORIES[category];
  if (!game) {
    return `
      <section class="hero hero-plain">
        <div class="hero-content">
          <div class="hero-text">
            <span class="hero-kicker">${icon(category, 16)} ${esc(cat.label)}</span>
            <h1>${esc(cat.label)}</h1>
            <p>${esc(cat.blurb)}</p>
          </div>
        </div>
      </section>`;
  }
  const media = game.bannerUrl
    ? `<img class="hero-banner" src="${esc(game.bannerUrl)}" alt="">`
    : artHtml(game, "game-art hero-art");
  return `
    <section class="hero">
      <div class="hero-content">
        <div class="hero-media">${media}</div>
        <div class="hero-text">
          <span class="hero-kicker">${icon("star", 14)} Featured in ${esc(cat.label)}</span>
          <h1>${esc(game.name)}</h1>
          <p>${esc(game.summary || game.description)}</p>
          <div class="hero-actions">
            <a class="btn btn-primary btn-lg" href="${esc(game.link)}" data-play="${esc(game.id)}">${icon("play", 16)}<span>Play</span></a>
            <button class="btn btn-ghost btn-lg" data-game="${esc(game.id)}">Details</button>
          </div>
        </div>
      </div>
    </section>`;
}

export function buildCategoryTab(category) {
  const cat = CATEGORIES[category];
  const games = gamesIn(category);
  const tab = document.createElement("div");
  tab.className = "page category-page";

  const empty = EMPTY_COPY[category] || {
    title: "Nothing here yet",
    text: "Games added to the registry under this tab will show up here.",
  };

  tab.innerHTML = `
    ${heroHtml(featuredIn(category), category)}
    <section class="shelf recent-shelf" hidden>
      <div class="shelf-head"><h2>Continue playing</h2></div>
      <div class="row-scroll"></div>
    </section>
    <section class="shelf">
      <div class="shelf-head">
        <h2>${esc(cat.heading || `All ${cat.label}`)} <span class="shelf-count">${games.length}</span></h2>
        ${
          games.length
            ? `<div class="chips" role="group" aria-label="Sort">
                ${Object.entries(SORTS)
                  .map(
                    ([k, s], i) =>
                      `<button class="chip${i === 0 ? " active" : ""}" data-sort="${k}">${s.label}</button>`,
                  )
                  .join("")}
              </div>`
            : ""
        }
      </div>
      ${
        games.length
          ? `<div class="card-grid"></div>`
          : `<div class="empty-state">${icon(category, 32)}<h3>${esc(empty.title)}</h3><p>${esc(empty.text)}</p></div>`
      }
    </section>`;

  const grid = tab.querySelector(".card-grid");
  let sortKey = "az";

  function renderGrid() {
    if (!grid) return;
    grid.innerHTML = [...games].sort(SORTS[sortKey].fn).map(cardHtml).join("");
  }

  function renderRecent() {
    const shelf = tab.querySelector(".recent-shelf");
    const recent = recentIds()
      .map(gameById)
      .filter((g) => g && g.category === category);
    shelf.hidden = recent.length === 0;
    shelf.querySelector(".row-scroll").innerHTML = recent.map(cardHtml).join("");
  }

  tab.querySelectorAll("[data-sort]").forEach((chip) =>
    chip.addEventListener("click", () => {
      sortKey = chip.dataset.sort;
      tab.querySelectorAll("[data-sort]").forEach((c) => c.classList.toggle("active", c === chip));
      renderGrid();
    }),
  );

  onRatingsChange(() => {
    if (sortKey === "az") refreshCardRatings(tab);
    else renderGrid();
    refreshCardRatings(tab.querySelector(".recent-shelf"));
  });

  renderGrid();
  renderRecent();

  const hero = tab.querySelector(".hero");
  const stopParticles = initParticles(hero, { count: 60 });

  return {
    el: tab,
    onShow: renderRecent,
    stop: stopParticles,
  };
}
