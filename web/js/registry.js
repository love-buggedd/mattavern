// Game registry: the data in ../registry/games.json, with links resolved.
import data from "../registry/games.json";

// Served from Netlify (production or a deploy preview):
// resolve against this origin so previews show their own assets. Anywhere else
// (local dev, or the single-file build opened on its own), fall back to the live site.
const HERE = typeof location !== "undefined" ? location : null;
const SAME_ORIGIN =
  HERE && /(^|\.)netlify\.app$|^localhost$|^127\.0\.0\.1$/.test(HERE.hostname);
export const SITE = SAME_ORIGIN ? HERE.origin + "/" : data.site;
export const CATEGORIES = data.categories;
export const CATEGORY_IDS = Object.keys(data.categories);

function absolute(path) {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  return new URL(path.replace(/^\//, ""), SITE).href;
}

// A game's play link: its own url, else site + path, else site + defaultDir + file.
export function resolveLink(entry) {
  if (entry.url) return entry.url;
  return absolute(entry.path || data.defaultDir + entry.file);
}

export const GAMES = data.games
  .filter((g) => !g.hidden)
  .map((g) => ({
    ...g,
    aliases: g.aliases || [],
    tags: g.tags || [],
    link: resolveLink(g),
    iconUrl: absolute(g.icon),
    bannerUrl: absolute(g.banner),
  }));

const BY_ID = new Map(GAMES.map((g) => [g.id, g]));

export const gameById = (id) => BY_ID.get(id) || null;
export const gamesIn = (category) => GAMES.filter((g) => g.category === category);
export const featuredIn = (category) => gamesIn(category).find((g) => g.featured) || null;
export const asset = absolute;
