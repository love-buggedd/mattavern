// Game registry: the data in ../registry/games.json, with links resolved.
import data from "../registry/games.json";

// Where links point.
// - Netlify (production or a deploy preview): everything resolves against this
//   origin, so previews show their own assets and games.
// - Firebase Hosting (mat-tavern.web.app / .firebaseapp.com): the page and its
//   images come from Firebase; game pages still open from the Netlify site.
// - Anywhere else (local dev, or the single-file build opened on its own):
//   everything falls back to the live Netlify site.
const HERE = typeof location !== "undefined" ? location : null;
const ON_NETLIFY = !!HERE && /(^|\.)netlify\.app$/.test(HERE.hostname);
const ON_FIREBASE = !!HERE && /(^|\.)(web\.app|firebaseapp\.com)$/.test(HERE.hostname);
const ORIGIN = HERE ? HERE.origin + "/" : data.site;
export const SITE = ON_NETLIFY ? ORIGIN : data.site;
const ASSET_SITE = ON_NETLIFY || ON_FIREBASE ? ORIGIN : data.site;
export const CATEGORIES = data.categories;
export const CATEGORY_IDS = Object.keys(data.categories);

function absolute(path, base = SITE) {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  return new URL(path.replace(/^\//, ""), base).href;
}

// Images and other files under assets/: shipped with the page on Firebase too.
const assetUrl = (path) => absolute(path, ASSET_SITE);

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
    iconUrl: assetUrl(g.icon),
    bannerUrl: assetUrl(g.banner),
  }));

const BY_ID = new Map(GAMES.map((g) => [g.id, g]));

export const gameById = (id) => BY_ID.get(id) || null;
export const gamesIn = (category) => GAMES.filter((g) => g.category === category);
export const featuredIn = (category) => gamesIn(category).find((g) => g.featured) || null;
export const asset = assetUrl;
