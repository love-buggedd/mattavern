// Game cards and the bits shared with the game window (art tile, stars).
import { CATEGORIES } from "./registry.js";
import { ratingOf } from "./game-data.js";
import { esc, hueOf, monogram, icon } from "./util.js";

// Square art: the game's icon if it has one, else a gradient monogram.
export function artHtml(game, cls = "game-art") {
  // Hues stay in the site's blue-violet-magenta band.
  const hue = 235 + (hueOf(game.id) % 95);
  const style = `--h:${hue};--h2:${hue + 35}`;
  const img = game.iconUrl
    ? `<img src="${esc(game.iconUrl)}" alt="" loading="lazy" onerror="this.remove()">`
    : "";
  return `<div class="${cls}" style="${style}"><span class="game-art-mono">${esc(monogram(game.name))}</span>${img}</div>`;
}

export function starsHtml(avg, size = 12) {
  let out = "";
  for (let i = 1; i <= 5; i++) {
    const fill = Math.max(0, Math.min(1, avg - (i - 1)));
    out += `<span class="star" style="--fill:${Math.round(fill * 100)}%">${icon("star", size)}${icon("star", size, 'class="star-on"')}</span>`;
  }
  return `<span class="stars" aria-hidden="true">${out}</span>`;
}

export function ratingText(id) {
  const r = ratingOf(id);
  return r.count ? r.avg.toFixed(1) : "–";
}

export function subtitleOf(game) {
  return game.system || CATEGORIES[game.category]?.label || "";
}

// A card is a single button: art, name, and a quiet meta line.
export function cardHtml(game) {
  const r = ratingOf(game.id);
  return `
    <button class="game-card" data-game="${esc(game.id)}" title="${esc(game.name)}">
      ${artHtml(game)}
      <span class="game-card-body">
        <span class="game-card-name">${esc(game.name)}</span>
        <span class="game-card-meta">
          <span>${esc(game.system || "")}</span>
          <span class="game-card-rating${r.count ? "" : " none"}" data-rating-for="${esc(game.id)}">${icon("star", 11)}<b>${ratingText(game.id)}</b></span>
        </span>
      </span>
    </button>`;
}

// Refresh every visible rating badge without re-rendering cards.
export function refreshCardRatings(root = document) {
  root.querySelectorAll("[data-rating-for]").forEach((el) => {
    const id = el.dataset.ratingFor;
    const r = ratingOf(id);
    el.classList.toggle("none", !r.count);
    el.querySelector("b").textContent = ratingText(id);
  });
}
