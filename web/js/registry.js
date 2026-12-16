// Game registry: the data in ../registry/games.json, with links resolved.
import data from "../registry/games.json";

export const SITE = data.site;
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
