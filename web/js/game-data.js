// Ratings, comments and "recently played", per game id.
//
// Firebase paths (rules in database.rules.json at the repo root):
//   game_ratings/{gameId}/{uid}       -> 1..5
//   game_comments/{gameId}/{pushId}   -> { uid, displayUsername, nameColor, pfp, text, time }
import { auth, db, TIMESTAMP, myProfileStamp } from "./firebase.js";
import { store, save } from "./util.js";

// ---- ratings -------------------------------------------------------------

const ratings = new Map(); // gameId -> { avg, count, mine }
const listeners = new Set();
let ratingsRef = null;
export let ratingsAvailable = true;

function notify() {
  for (const fn of listeners) fn();
}

export function onRatingsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function ratingOf(id) {
  return ratings.get(id) || { avg: 0, count: 0, mine: 0 };
}

export function startRatings() {
  if (ratingsRef) return;
  ratingsRef = db.ref("game_ratings");
  ratingsRef.on(
    "value",
    (snap) => {
      ratingsAvailable = true;
      const myUid = auth.currentUser?.uid;
      ratings.clear();
      snap.forEach((gameSnap) => {
        let sum = 0;
        let count = 0;
        let mine = 0;
        gameSnap.forEach((r) => {
          const v = Number(r.val());
          if (!(v >= 1 && v <= 5)) return;
          sum += v;
          count += 1;
          if (r.key === myUid) mine = v;
        });
        if (count) ratings.set(gameSnap.key, { avg: sum / count, count, mine });
      });
      notify();
    },
    (err) => {
      // Most likely the database rules don't allow this path yet.
      console.warn("Ratings unavailable:", err.message);
      ratingsAvailable = false;
      notify();
    },
  );
}

export function stopRatings() {
  if (ratingsRef) ratingsRef.off();
  ratingsRef = null;
  ratings.clear();
}

export function rate(gameId, value) {
  const uid = auth.currentUser?.uid;
  if (!uid) return Promise.reject(new Error("Not signed in"));
  const ref = db.ref(`game_ratings/${gameId}/${uid}`);
  return value ? ref.set(value) : ref.remove();
}

// ---- comments ------------------------------------------------------------

// Live comment list for one game. Calls back with the newest-first array.
export function watchComments(gameId, onList, onError) {
  const ref = db.ref(`game_comments/${gameId}`).orderByChild("time").limitToLast(100);
  const cb = (snap) => {
    const list = [];
    snap.forEach((c) => {
      list.push({ key: c.key, ...c.val() });
    });
    onList(list.reverse());
  };
  ref.on("value", cb, (err) => onError && onError(err));
  return () => ref.off("value", cb);
}

export async function postComment(gameId, text) {
  const stamp = await myProfileStamp();
  // Keep within the database rules: pfp up to 2000 chars, name up to 100, nameColor a #rrggbb hex.
  if (stamp.pfp.length > 2000) stamp.pfp = "";
  stamp.displayUsername = stamp.displayUsername.slice(0, 100);
  if (!/^#[0-9a-fA-F]{6}$/.test(stamp.nameColor)) delete stamp.nameColor;
  return db.ref(`game_comments/${gameId}`).push({ ...stamp, text: text.slice(0, 500), time: TIMESTAMP });
}

export function deleteComment(gameId, key) {
  return db.ref(`game_comments/${gameId}/${key}`).remove();
}

// ---- recently played (this browser only) ---------------------------------

const RECENT_KEY = "recent";

export function recentIds() {
  return store(RECENT_KEY, []);
}

export function markPlayed(gameId) {
  const list = recentIds().filter((id) => id !== gameId);
  list.unshift(gameId);
  save(RECENT_KEY, list.slice(0, 12));
}
