// The game window: icon, name, description, ratings, comments and the Play button.
import { auth, session } from "./firebase.js";
import {
  ratingOf,
  ratingsAvailable,
  onRatingsChange,
  rate,
  watchComments,
  postComment,
  deleteComment,
  markPlayed,
} from "./game-data.js";
import { artHtml, starsHtml, subtitleOf } from "./cards.js";
import { showProfileModal } from "./chat.js";
import { esc, icon, timeAgo, fillAvatar } from "./util.js";

let overlay = null;
let current = null;
let stopComments = null;
let requestClose = () => {};

function build() {
  overlay = document.createElement("div");
  overlay.id = "game-modal";
  overlay.className = "modal-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.innerHTML = `
    <div class="modal-window game-window">
      <button class="modal-close" title="Close (Esc)">${icon("close", 18)}</button>
      <header class="gw-head">
        <div class="gw-art"></div>
        <div class="gw-title">
          <span class="gw-kicker"></span>
          <h2 class="gw-name"></h2>
          <div class="gw-score"></div>
          <div class="gw-actions">
            <a class="btn btn-primary gw-play">${icon("play", 16)}<span>Play</span></a>
            <a class="btn btn-ghost gw-newtab" target="_blank" rel="noopener" title="Open in a new tab">${icon("external", 16)}<span>New tab</span></a>
          </div>
        </div>
      </header>
      <div class="gw-body">
        <section class="gw-section">
          <h3>About</h3>
          <p class="gw-desc"></p>
        </section>
        <section class="gw-section">
          <h3>Your rating</h3>
          <div class="gw-rate" role="radiogroup" aria-label="Your rating"></div>
          <p class="gw-rate-note"></p>
        </section>
        <section class="gw-section">
          <h3>Comments <span class="gw-count"></span></h3>
          <form class="gw-comment-form">
            <textarea maxlength="500" rows="2" placeholder="Say something about this game..."></textarea>
            <button class="btn btn-primary" type="submit" title="Post">${icon("send", 16)}</button>
          </form>
          <p class="gw-comment-note"></p>
          <div class="gw-comments"></div>
        </section>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) requestClose();
  });
  overlay.querySelector(".modal-close").addEventListener("click", () => requestClose());
  document.addEventListener("keydown", (e) => {
    if (
      e.key === "Escape" &&
      overlay.classList.contains("open") &&
      !document.querySelector("#search-overlay.open")
    )
      requestClose();
  });

  overlay.querySelector(".gw-play").addEventListener("click", () => current && markPlayed(current.id));
  overlay.querySelector(".gw-newtab").addEventListener("click", () => current && markPlayed(current.id));

  // star picker
  const rateEl = overlay.querySelector(".gw-rate");
  for (let i = 1; i <= 5; i++) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "rate-star";
    b.dataset.value = i;
    b.setAttribute("role", "radio");
    b.title = `${i} star${i > 1 ? "s" : ""}`;
    b.innerHTML = icon("star", 26);
    b.addEventListener("mouseenter", () => paintRate(i));
    b.addEventListener("focus", () => paintRate(i));
    b.addEventListener("click", async () => {
      if (!current) return;
      const mine = ratingOf(current.id).mine;
      const next = mine === i ? 0 : i; // click your rating again to clear it
      paintRate(next);
      try {
        await rate(current.id, next);
        setNote(".gw-rate-note", next ? "Saved." : "Rating removed.");
      } catch (err) {
        console.error(err);
        setNote(".gw-rate-note", "Couldn't save your rating. The database may not allow it yet.", true);
      }
    });
    rateEl.appendChild(b);
  }
  rateEl.addEventListener("mouseleave", () => current && paintRate(ratingOf(current.id).mine));

  // comment form
  const form = overlay.querySelector(".gw-comment-form");
  const ta = form.querySelector("textarea");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = ta.value.trim();
    if (!text || !current || !auth.currentUser) return;
    const btn = form.querySelector("button");
    btn.disabled = true;
    try {
      await postComment(current.id, text);
      ta.value = "";
      setNote(".gw-comment-note", "");
    } catch (err) {
      console.error(err);
      setNote(".gw-comment-note", "Couldn't post. The database may not allow comments yet.", true);
    } finally {
      btn.disabled = false;
    }
  });
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  onRatingsChange(() => {
    if (current) renderScore();
  });
}

function setNote(sel, text, isError = false) {
  const el = overlay.querySelector(sel);
  el.textContent = text;
  el.classList.toggle("error", isError);
}

function paintRate(value) {
  overlay.querySelectorAll(".rate-star").forEach((b) => {
    const on = Number(b.dataset.value) <= value;
    b.classList.toggle("on", on);
    b.setAttribute("aria-checked", String(Number(b.dataset.value) === value));
  });
}

function renderScore() {
  const r = ratingOf(current.id);
  overlay.querySelector(".gw-score").innerHTML = r.count
    ? `${starsHtml(r.avg, 15)}<b>${r.avg.toFixed(1)}</b><span>${r.count} rating${r.count > 1 ? "s" : ""}</span>`
    : ratingsAvailable
      ? `${starsHtml(0, 15)}<span>No ratings yet</span>`
      : `<span>Ratings are offline</span>`;
  paintRate(r.mine);
}

function renderComments(list) {
  const wrap = overlay.querySelector(".gw-comments");
  overlay.querySelector(".gw-count").textContent = list.length ? `(${list.length})` : "";
  wrap.innerHTML = "";
  if (!list.length) {
    wrap.innerHTML = `<p class="gw-empty">No comments yet. Be the first.</p>`;
    return;
  }
  const myUid = auth.currentUser?.uid;
  for (const c of list) {
    const row = document.createElement("div");
    row.className = "gw-comment";
    row.innerHTML = `
      <div class="gw-c-pfp"></div>
      <div class="gw-c-body">
        <div class="gw-c-head">
          <span class="gw-c-name" style="color:${esc(c.nameColor || "#d24cff")}">${esc(c.displayUsername || "Anonymous")}</span>
          <span class="gw-c-time" title="${c.time ? esc(new Date(c.time).toLocaleString()) : ""}">${esc(timeAgo(c.time))}</span>
        </div>
        <p class="gw-c-text">${esc(c.text)}</p>
      </div>`;
    fillAvatar(row.querySelector(".gw-c-pfp"), c.pfp, 16);
    if (c.uid) {
      for (const el of [row.querySelector(".gw-c-pfp"), row.querySelector(".gw-c-name")]) {
        el.classList.add("clickable");
        el.addEventListener("click", () => showProfileModal(c.uid));
      }
    }
    if (c.uid === myUid || session.isAdmin) {
      const del = document.createElement("button");
      del.className = "gw-c-del";
      del.title = "Delete comment";
      del.innerHTML = icon("trash", 13);
      del.addEventListener("click", () => deleteComment(current.id, c.key).catch(console.error));
      row.appendChild(del);
    }
    wrap.appendChild(row);
  }
}

// Show the window for `game`. `onRequestClose` is called on Esc, backdrop click or ×.
export function openGameModal(game, onRequestClose) {
  if (!overlay) build();
  requestClose = onRequestClose || closeGameModal;
  if (current?.id !== game.id) {
    if (stopComments) stopComments();
    current = game;
    overlay.querySelector(".gw-art").innerHTML = artHtml(game, "game-art game-art-lg");
    overlay.querySelector(".gw-kicker").textContent = subtitleOf(game);
    overlay.querySelector(".gw-name").textContent = game.name;
    overlay.querySelector(".gw-desc").textContent = game.description || "No description yet.";
    overlay.querySelector(".gw-play").href = game.link;
    overlay.querySelector(".gw-newtab").href = game.link;
    overlay.querySelector(".gw-comments").innerHTML = `<p class="gw-empty">Loading comments...</p>`;
    overlay.querySelector(".gw-count").textContent = "";
    setNote(".gw-rate-note", "");
    setNote(".gw-comment-note", "");
    renderScore();
    stopComments = watchComments(game.id, renderComments, (err) => {
      console.warn("Comments unavailable:", err.message);
      overlay.querySelector(".gw-comments").innerHTML =
        `<p class="gw-empty">Comments are offline right now.</p>`;
    });
  }
  overlay.classList.add("open");
  document.body.classList.add("modal-open");
  overlay.querySelector(".gw-play").focus({ preventScroll: true });
}

export function closeGameModal() {
  if (!overlay) return;
  overlay.classList.remove("open");
  document.body.classList.remove("modal-open");
  if (stopComments) stopComments();
  stopComments = null;
  current = null;
}
