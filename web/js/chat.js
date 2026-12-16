// Chat tab: text channels, direct messages, member list and presence.
//
// Layout (left to right): a rail to switch between the Tavern's channels and
// DMs, a sidebar listing channels or conversations, the open conversation, and
// a member list. Messages support replies, reactions, edits, deletes, typing
// indicators, unread markers and a small Markdown subset.
//
// Database paths (all covered by database.rules.json):
//   messages/{channel}/{msgId}         channel messages
//   dms/{a_b}/messages/{msgId}         direct messages; dms/{a_b}/last* for previews
//   user_dms/{uid}/{a_b}               which conversations a user has
//   presence/{uid}                     { connections: {id: true}, lastSeen }
//   typing/channels/{channel}/{uid}    time the user last typed
//   typing/dms/{a_b}/{uid}
//   last_read/{uid}/{channel or a_b}   time the user last read that room
import { auth, db, session, TIMESTAMP, myProfileStamp, DEFAULT_NAME_COLOR } from "./firebase.js";
import { icon, makePfpPlaceholder, fillAvatar } from "./util.js";
import { asset } from "./registry.js";
import { renderText, mentions, sameDay, clock, stamp, dayLabel } from "./chat-format.js";
import {
  showProfileModal,
  setOpenDMHandler,
  closeProfileModal,
  watchProfile,
  cachedProfile,
  clearProfileCache,
  nameColorOf,
} from "./chat-profile.js";

export { showProfileModal, openDM } from "./chat-profile.js";

// Channels are fixed here and in database.rules.json; add a channel in both places.
// "universal" keeps the id of the original room so its history carries over.
export const CHANNELS = [
  { id: "universal", name: "general", topic: "Hang out and talk about anything" },
  { id: "games", name: "games", topic: "What are you playing? Scores, tips and finds" },
  { id: "off-topic", name: "off-topic", topic: "Music, memes and everything else" },
];

// Reaction keys are fixed in database.rules.json too.
export const REACTIONS = [
  ["thumbsup", "👍"],
  ["heart", "❤️"],
  ["joy", "😂"],
  ["fire", "🔥"],
  ["wow", "😮"],
  ["sob", "😭"],
  ["skull", "💀"],
  ["party", "🎉"],
];
const REACTION_EMOJI = Object.fromEntries(REACTIONS);

const MAX_LEN = 500;
const PAGE = 50;
const GROUP_MS = 7 * 60 * 1000;
const TYPING_MS = 8000;

const EXTRA_ICONS = {
  reply: '<polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  edit: '<path d="M12 20h9"/><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"/>',
  smile:
    '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" x2="9.01" y1="9" y2="9"/><line x1="15" x2="15.01" y1="9" y2="9"/>',
  menu: '<line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/>',
  at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
};
function ico(name, size = 18) {
  if (!EXTRA_ICONS[name]) return icon(name, size);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${EXTRA_ICONS[name]}</svg>`;
}

const isParticipant = (convId, uid) => convId.split("_").includes(uid);
const otherOf = (convId, me) => convId.split("_").find((u) => u !== me) ?? convId.split("_")[0];

// ---------------------------------------------------------------------------
// State shared across sign-ins (reset by resetChat)

const state = {
  tab: null,
  mode: "server", // "server" | "dms"
  room: null, // the open Room
  lastChannel: "universal",
  lastDM: null,
  lastRead: {}, // room key -> ms
  latest: {}, // room key -> { time, uid }
  dmConvs: new Set(),
  presence: {}, // uid -> { online, lastSeen }
  members: new Set(), // every registered member who has signed in (members/{uid})
  offs: [], // functions that detach global listeners
  myConnRef: null,
};

function myUid() {
  return auth.currentUser?.uid || null;
}

function myNames() {
  const p = cachedProfile(myUid()) || {};
  return [p.displayUsername, session.username].filter(Boolean);
}

// ---------------------------------------------------------------------------
// Markup

export const CHAT_TAB_HTML = `
  <div class="cx" data-mode="server">
    <nav class="cx-rail" aria-label="Chat spaces">
      <button class="cx-rail-btn" data-mode-btn="dms" title="Direct messages">${ico("at", 22)}<i class="cx-pip"></i></button>
      <span class="cx-rail-sep"></span>
      <button class="cx-rail-btn" data-mode-btn="server" title="Mät Tavern">
        <img src="${asset("assets/mattavern.png")}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('b'),{textContent:'MT'}))">
        <i class="cx-pip"></i>
      </button>
    </nav>

    <aside class="cx-side">
      <header class="cx-side-head"><span class="cx-side-title">Mät Tavern</span></header>
      <div class="cx-side-list" id="cx-side-list"></div>
      <div class="cx-me" id="cx-me">
        <button class="cx-me-who" title="Your profile">
          <span class="cx-avatar"><span class="cx-avatar-img"></span><i class="cx-status online"></i></span>
          <span class="cx-me-text"><b class="cx-me-name">…</b><small>Online</small></span>
        </button>
      </div>
    </aside>

    <section class="cx-main" aria-label="Conversation">
      <header class="cx-main-head">
        <button class="cx-icon-btn cx-menu-btn" title="Channels">${ico("menu")}</button>
        <span class="cx-room-icon"></span>
        <h2 class="cx-room-name"></h2>
        <span class="cx-room-topic"></span>
        <button class="cx-icon-btn cx-members-btn active" title="Member list">${icon("users", 18)}</button>
      </header>
      <div class="cx-scroller" id="cx-scroller" tabindex="0">
        <div class="cx-messages" id="cx-messages" role="log" aria-live="polite"></div>
      </div>
      <div class="cx-compose">
        <div class="cx-replying" hidden>
          <span>Replying to <b class="cx-replying-name"></b></span>
          <button class="cx-icon-btn" title="Cancel reply">${icon("close", 14)}</button>
        </div>
        <div class="cx-input-wrap">
          <textarea class="cx-input" rows="1" maxlength="${MAX_LEN}" placeholder="Message" autocomplete="off"></textarea>
          <span class="cx-count" hidden></span>
          <button class="cx-icon-btn cx-send" title="Send">${icon("send", 18)}</button>
        </div>
        <div class="cx-typing" aria-live="polite"></div>
      </div>
      <div class="cx-empty" hidden>
        <p>No direct messages yet.</p>
        <small>Open someone's profile from a message or the member list and press Message.</small>
      </div>
    </section>

    <aside class="cx-members" id="cx-members" aria-label="Members"></aside>
    <div class="cx-scrim"></div>
  </div>
`;

// ---------------------------------------------------------------------------
// Rooms: one open conversation with live messages

class Room {
  constructor(spec) {
    Object.assign(this, spec); // kind, key, path, typingPath, name, topic, otherUid?
    this.msgs = new Map(); // key -> msg
    this.els = new Map(); // key -> { el, sig }
    this.oldestTime = Infinity;
    this.noMore = false;
    this.loading = false;
    this.live = null;
    this.handlers = null;
    this.replyTo = null;
    this.editing = null; // { key, draft }
    this.unreadFrom = state.lastRead[this.key] ?? null;
    this.typing = {};
    this.closed = false;
  }

  ref() {
    return db.ref(this.path);
  }

  async open() {
    const snap = await this.ref().orderByChild("time").limitToLast(PAGE).get();
    if (this.closed) return;
    snap.forEach((s) => this.put(s.key, s.val()));
    if (snap.numChildren() < PAGE) this.noMore = true;
    this.attachLive();
    this.render({ toBottom: true });

    const typingRef = db.ref(this.typingPath);
    this.typingCb = typingRef.on(
      "value",
      (s) => {
        this.typing = s.val() || {};
        renderTyping();
      },
      () => {},
    );
    this.typingRef = typingRef;
  }

  put(key, val) {
    if (!val || typeof val.time !== "number") return;
    val._key = key;
    this.msgs.set(key, val);
    if (val.time < this.oldestTime) this.oldestTime = val.time;
  }

  attachLive() {
    if (this.live) for (const [ev, fn] of this.handlers) this.live.off(ev, fn);
    const start = this.oldestTime === Infinity ? Date.now() - 60000 : this.oldestTime;
    this.live = this.ref().orderByChild("time").startAt(start);
    const changed = (s) => {
      this.put(s.key, s.val());
      this.queueRender();
      if (s.val()?.uid !== myUid()) markRead(this);
    };
    const removed = (s) => {
      this.msgs.delete(s.key);
      this.queueRender();
    };
    this.handlers = [
      ["child_added", changed],
      ["child_changed", (s) => (this.put(s.key, s.val()), this.queueRender())],
      ["child_removed", removed],
    ];
    for (const [ev, fn] of this.handlers) this.live.on(ev, fn, () => {});
  }

  async loadOlder() {
    if (this.loading || this.noMore || this.oldestTime === Infinity) return;
    this.loading = true;
    try {
      const snap = await this.ref().orderByChild("time").endBefore(this.oldestTime).limitToLast(PAGE).get();
      if (this.closed) return;
      if (snap.numChildren() < PAGE) this.noMore = true;
      const scroller = els().scroller;
      const fromBottom = scroller.scrollHeight - scroller.scrollTop;
      snap.forEach((s) => this.put(s.key, s.val()));
      this.attachLive();
      this.render();
      scroller.scrollTop = scroller.scrollHeight - fromBottom;
    } finally {
      this.loading = false;
    }
  }

  queueRender() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = null;
      if (!this.closed) this.render();
    });
  }

  sorted() {
    return [...this.msgs.values()].sort((a, b) => a.time - b.time || (a._key < b._key ? -1 : 1));
  }

  render({ toBottom = false } = {}) {
    const { scroller, messages } = els();
    const nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
    const list = this.sorted();
    const me = myUid();
    const names = myNames();
    const frag = document.createDocumentFragment();

    const intro = document.createElement("div");
    intro.className = "cx-intro";
    if (this.noMore) {
      const big = document.createElement("div");
      big.className = "cx-intro-icon";
      big.innerHTML = this.kind === "channel" ? icon("hash", 34) : ico("at", 34);
      const h = document.createElement("h3");
      h.textContent = this.kind === "channel" ? `Welcome to #${this.name}` : this.name;
      const p = document.createElement("p");
      p.textContent =
        this.kind === "channel"
          ? `This is the start of the #${this.name} channel. ${this.topic}.`
          : `This is the start of your direct messages with ${this.name}.`;
      intro.append(big, h, p);
    } else {
      intro.classList.add("more");
      intro.textContent = "· · ·";
    }
    frag.appendChild(intro);

    let prev = null;
    let dividerDone = false;
    const used = new Set();
    for (const m of list) {
      if (!prev || !sameDay(prev.time, m.time)) {
        const d = document.createElement("div");
        d.className = "cx-divider";
        d.innerHTML = `<span></span>`;
        d.firstChild.textContent = dayLabel(m.time);
        frag.appendChild(d);
        prev = null;
      }
      const isNew = !dividerDone && this.unreadFrom != null && m.time > this.unreadFrom && m.uid !== me;
      if (isNew) {
        dividerDone = true;
        const d = document.createElement("div");
        d.className = "cx-divider cx-new";
        d.innerHTML = "<span>New</span>";
        frag.appendChild(d);
      }
      const compact =
        prev && !isNew && prev.uid === m.uid && !m.replyTo && m.time - prev.time < GROUP_MS;
      const mention = m.uid !== me && mentions(m.text, names);
      const editing = this.editing?.key === m._key;
      const sig = JSON.stringify([m, compact, mention, editing, this.replyTo?.key === m._key, session.isAdmin]);
      const cached = this.els.get(m._key);
      let el;
      if (cached && cached.sig === sig && !editing) el = cached.el;
      else {
        el = buildMessage(this, m, { compact, mention, editing, me });
        this.els.set(m._key, { el, sig });
      }
      used.add(m._key);
      frag.appendChild(el);
      prev = m;
    }
    for (const k of this.els.keys()) if (!used.has(k)) this.els.delete(k);

    messages.replaceChildren(frag);
    if (this.editing) {
      const ta = messages.querySelector(".cx-edit textarea");
      if (ta) {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }
    }
    if (toBottom || nearBottom) scroller.scrollTop = scroller.scrollHeight;
  }

  close() {
    this.closed = true;
    if (this.live) for (const [ev, fn] of this.handlers) this.live.off(ev, fn);
    if (this.typingRef) this.typingRef.off("value", this.typingCb);
    stopTyping(this);
    if (this.raf) cancelAnimationFrame(this.raf);
  }
}

// ---------------------------------------------------------------------------
// One message

function buildMessage(room, m, { compact, mention, editing, me }) {
  const el = document.createElement("article");
  el.className = "cx-msg";
  el.dataset.key = m._key;
  if (compact) el.classList.add("compact");
  if (mention) el.classList.add("mentioned");
  if (room.replyTo?.key === m._key) el.classList.add("replying");

  if (m.replyTo && !compact) {
    const r = document.createElement("button");
    r.className = "cx-reply-ref";
    const who = document.createElement("b");
    who.textContent = "@" + (m.replyTo.name || "someone");
    const what = document.createElement("span");
    what.textContent = m.replyTo.text || "";
    r.insertAdjacentHTML("afterbegin", ico("reply", 13));
    r.append(who, what);
    r.addEventListener("click", () => jumpTo(m.replyTo.key));
    el.appendChild(r);
  }

  const gutter = document.createElement("div");
  gutter.className = "cx-gutter";
  if (compact) {
    const t = document.createElement("time");
    t.textContent = clock(m.time);
    t.title = stamp(m.time);
    gutter.appendChild(t);
  } else {
    const av = document.createElement("button");
    av.className = "cx-avatar-img";
    av.title = m.displayUsername || "";
    fillAvatar(av, m.pfp, 20);
    av.addEventListener("click", () => m.uid && showProfileModal(m.uid));
    gutter.appendChild(av);
  }
  el.appendChild(gutter);

  const body = document.createElement("div");
  body.className = "cx-body";
  if (!compact) {
    const head = document.createElement("div");
    head.className = "cx-head";
    const name = document.createElement("button");
    name.className = "cx-name";
    name.style.color = m.nameColor || DEFAULT_NAME_COLOR;
    name.textContent = m.displayUsername || "Anonymous";
    name.addEventListener("click", () => m.uid && showProfileModal(m.uid));
    const t = document.createElement("time");
    t.textContent = stamp(m.time);
    head.append(name, t);
    body.appendChild(head);
  }

  if (editing) {
    body.appendChild(buildEditor(room, m));
  } else {
    const text = document.createElement("div");
    text.className = "cx-text";
    text.appendChild(renderText(m.text || "", { isMe: (n) => myNames().some((x) => x.toLowerCase() === n.toLowerCase()) }));
    if (m.editedAt) {
      const ed = document.createElement("small");
      ed.className = "cx-edited";
      ed.textContent = "(edited)";
      ed.title = stamp(m.editedAt);
      text.appendChild(ed);
    }
    body.appendChild(text);
  }

  const reactions = m.reactions || {};
  const chips = REACTIONS.filter(([k]) => reactions[k] && Object.keys(reactions[k]).length);
  if (chips.length) {
    const row = document.createElement("div");
    row.className = "cx-reactions";
    for (const [k, emoji] of chips) {
      const uids = Object.keys(reactions[k]);
      const chip = document.createElement("button");
      chip.className = "cx-chip";
      if (uids.includes(me)) chip.classList.add("mine");
      chip.textContent = `${emoji} ${uids.length}`;
      chip.title = uids.map((u) => cachedProfile(u)?.displayUsername || "someone").join(", ");
      chip.addEventListener("click", () => toggleReaction(room, m, k));
      row.appendChild(chip);
    }
    const add = document.createElement("button");
    add.className = "cx-chip cx-chip-add";
    add.title = "Add reaction";
    add.innerHTML = ico("smile", 15);
    add.addEventListener("click", (e) => openPicker(e.currentTarget, room, m));
    row.appendChild(add);
    body.appendChild(row);
  }
  el.appendChild(body);

  if (!editing) el.appendChild(buildToolbar(room, m, me));
  return el;
}

function buildToolbar(room, m, me) {
  const bar = document.createElement("div");
  bar.className = "cx-tools";
  const mk = (name, title, fn) => {
    const b = document.createElement("button");
    b.title = title;
    b.innerHTML = name === "trash" ? icon("trash", 16) : ico(name, 16);
    b.addEventListener("click", fn);
    bar.appendChild(b);
    return b;
  };
  // A few quick reactions, then the full picker.
  for (const [k, emoji] of REACTIONS.slice(0, 3)) {
    const b = document.createElement("button");
    b.className = "cx-quick";
    b.title = `React ${emoji}`;
    b.textContent = emoji;
    b.addEventListener("click", () => toggleReaction(room, m, k));
    bar.appendChild(b);
  }
  mk("smile", "Add reaction", (e) => openPicker(e.currentTarget, room, m));
  mk("reply", "Reply", () => startReply(room, m));
  if (m.uid === me) mk("edit", "Edit", () => startEdit(room, m));
  if (m.uid === me || session.isAdmin) {
    const del = mk("trash", "Delete (click twice)", () => {
      if (!del.classList.contains("armed")) {
        del.classList.add("armed");
        del.title = "Click again to delete";
        setTimeout(() => del.classList.remove("armed"), 3000);
        return;
      }
      deleteMessage(room, m);
    });
    del.classList.add("danger");
  }
  return bar;
}

function buildEditor(room, m) {
  const wrap = document.createElement("div");
  wrap.className = "cx-edit";
  const ta = document.createElement("textarea");
  ta.maxLength = MAX_LEN;
  ta.value = room.editing.draft ?? m.text;
  ta.rows = 1;
  autoGrow(ta);
  ta.addEventListener("input", () => {
    room.editing.draft = ta.value;
    autoGrow(ta);
  });
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      cancelEdit(room);
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      saveEdit(room, m, ta.value);
    }
  });
  const hint = document.createElement("small");
  hint.innerHTML = "Escape to <a href='#' data-x='cancel'>cancel</a> · Enter to <a href='#' data-x='save'>save</a>";
  hint.addEventListener("click", (e) => {
    const x = e.target.dataset.x;
    if (!x) return;
    e.preventDefault();
    if (x === "cancel") cancelEdit(room);
    else saveEdit(room, m, ta.value);
  });
  wrap.append(ta, hint);
  requestAnimationFrame(() => autoGrow(ta));
  return wrap;
}

// ---------------------------------------------------------------------------
// Message actions

async function sendMessage(room, text) {
  const me = myUid();
  if (!me) return;
  const stampData = await myProfileStamp();
  const msg = { ...stampData, text, time: TIMESTAMP };
  if (room.replyTo) {
    const r = room.replyTo;
    msg.replyTo = {
      key: r.key,
      uid: r.uid || "",
      name: (r.name || "someone").slice(0, 100),
      text: (r.text || "").replace(/\s+/g, " ").slice(0, 120),
    };
  }
  room.replyTo = null;
  renderReplyBar(room);
  stopTyping(room);
  await room.ref().push(msg);
  if (room.kind === "dm") {
    await db.ref(`dms/${room.convId}`).update({ lastMessage: text.slice(0, MAX_LEN), lastTime: TIMESTAMP, lastUid: me });
  }
  markRead(room, true);
}

function startReply(room, m) {
  room.replyTo = { key: m._key, uid: m.uid, name: m.displayUsername, text: m.text };
  renderReplyBar(room);
  room.render();
  els().input.focus();
}

function startEdit(room, m) {
  room.editing = { key: m._key, draft: m.text };
  room.render();
}

function cancelEdit(room) {
  room.editing = null;
  room.render();
  els().input.focus();
}

async function saveEdit(room, m, value) {
  const text = value.trim();
  if (!text) {
    // Discord-style: emptying a message offers to delete it; here we keep it simple and delete.
    room.editing = null;
    await deleteMessage(room, m);
    return;
  }
  room.editing = null;
  if (text !== m.text) {
    await db.ref(`${room.path}/${m._key}`).update({ text, editedAt: TIMESTAMP }).catch(console.error);
  } else room.render();
  els().input.focus();
}

async function deleteMessage(room, m) {
  await db.ref(`${room.path}/${m._key}`).remove().catch(console.error);
}

function toggleReaction(room, m, key) {
  const me = myUid();
  const ref = db.ref(`${room.path}/${m._key}/reactions/${key}/${me}`);
  const has = m.reactions?.[key]?.[me];
  (has ? ref.remove() : ref.set(true)).catch(console.error);
}

function jumpTo(key) {
  const el = els().messages.querySelector(`[data-key="${CSS.escape(key)}"]`);
  if (!el) return;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.classList.add("flash");
  setTimeout(() => el.classList.remove("flash"), 1600);
}

// ---------------------------------------------------------------------------
// Reaction picker (one floating popover)

let pickerEl = null;
function openPicker(anchor, room, m) {
  closePicker();
  pickerEl = document.createElement("div");
  pickerEl.className = "cx-picker";
  for (const [k, emoji] of REACTIONS) {
    const b = document.createElement("button");
    b.textContent = emoji;
    b.title = k;
    b.addEventListener("click", () => {
      toggleReaction(room, m, k);
      closePicker();
    });
    pickerEl.appendChild(b);
  }
  document.body.appendChild(pickerEl);
  const r = anchor.getBoundingClientRect();
  const w = pickerEl.offsetWidth;
  pickerEl.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))}px`;
  pickerEl.style.top = `${Math.max(8, r.top - pickerEl.offsetHeight - 6)}px`;
  setTimeout(() => document.addEventListener("pointerdown", outsidePicker), 0);
}
function outsidePicker(e) {
  if (pickerEl && !pickerEl.contains(e.target)) closePicker();
}
function closePicker() {
  document.removeEventListener("pointerdown", outsidePicker);
  pickerEl?.remove();
  pickerEl = null;
}

// ---------------------------------------------------------------------------
// Typing indicator

function noteTyping(room) {
  const me = myUid();
  if (!me || !room) return;
  const now = Date.now();
  if (room.typingSentAt && now - room.typingSentAt < 3000) return;
  room.typingSentAt = now;
  const ref = db.ref(`${room.typingPath}/${me}`);
  if (!room.typingDisconnect) {
    room.typingDisconnect = true;
    ref.onDisconnect().remove();
  }
  ref.set(TIMESTAMP).catch(() => {});
}

function stopTyping(room) {
  const me = myUid();
  if (!me || !room?.typingSentAt) return;
  room.typingSentAt = 0;
  db.ref(`${room.typingPath}/${me}`).remove().catch(() => {});
}

let typingTimer = null;
function renderTyping() {
  const room = state.room;
  const out = els().typing;
  if (!room) return (out.textContent = "");
  const me = myUid();
  const cutoff = Date.now() - TYPING_MS;
  const who = Object.entries(room.typing || {})
    .filter(([uid, t]) => uid !== me && typeof t === "number" && t > cutoff)
    .map(([uid]) => cachedProfile(uid)?.displayUsername || "Someone");
  out.replaceChildren();
  if (!who.length) return;
  const dots = document.createElement("span");
  dots.className = "cx-dots";
  dots.innerHTML = "<i></i><i></i><i></i>";
  const names = document.createElement("span");
  const shown = who.length > 3 ? "Several people are" : `${who.join(", ").replace(/, ([^,]*)$/, " and $1")} ${who.length > 1 ? "are" : "is"}`;
  names.textContent = `${shown} typing…`;
  out.append(dots, names);
}

// ---------------------------------------------------------------------------
// Unread tracking

function markRead(room, force = false) {
  const me = myUid();
  if (!me || !room || room !== state.room) return;
  if (!force && (document.hidden || state.tab?.hidden)) return;
  const latest = state.latest[room.key]?.time || Date.now();
  if ((state.lastRead[room.key] || 0) >= latest && !force) return;
  state.lastRead[room.key] = Math.max(latest, state.lastRead[room.key] || 0);
  db.ref(`last_read/${me}/${room.key}`).set(TIMESTAMP).catch(() => {});
  renderUnread();
}

function isUnread(key) {
  const l = state.latest[key];
  if (!l || l.uid === myUid()) return false;
  return l.time > (state.lastRead[key] || 0);
}

function renderUnread() {
  if (!state.tab) return;
  const list = els().sideList;
  list.querySelectorAll("[data-room]").forEach((item) => {
    item.classList.toggle("unread", isUnread(item.dataset.room) && state.room?.key !== item.dataset.room);
  });
  const chUnread = CHANNELS.some((c) => isUnread(c.id) && state.room?.key !== c.id);
  const dmUnread = [...state.dmConvs].some((k) => isUnread(k) && state.room?.key !== k);
  state.tab.querySelector('[data-mode-btn="server"]').classList.toggle("unread", chUnread);
  state.tab.querySelector('[data-mode-btn="dms"]').classList.toggle("unread", dmUnread);
  document.querySelector('.tab-link[data-tab="chat"]')?.classList.toggle("has-unread", chUnread || dmUnread);
}

// ---------------------------------------------------------------------------
// Sidebar, header and member list

function els() {
  const t = state.tab;
  return {
    root: t.querySelector(".cx"),
    sideList: t.querySelector("#cx-side-list"),
    sideTitle: t.querySelector(".cx-side-title"),
    scroller: t.querySelector("#cx-scroller"),
    messages: t.querySelector("#cx-messages"),
    input: t.querySelector(".cx-input"),
    typing: t.querySelector(".cx-typing"),
    members: t.querySelector("#cx-members"),
  };
}

function renderSidebar() {
  const { sideList, sideTitle } = els();
  sideList.replaceChildren();
  if (state.mode === "server") {
    sideTitle.textContent = "Mät Tavern";
    const cat = document.createElement("p");
    cat.className = "cx-cat";
    cat.textContent = "Text channels";
    sideList.appendChild(cat);
    for (const c of CHANNELS) {
      const b = document.createElement("button");
      b.className = "cx-item cx-channel";
      b.dataset.room = c.id;
      b.innerHTML = icon("hash", 18);
      const s = document.createElement("span");
      s.textContent = c.name;
      b.appendChild(s);
      b.classList.toggle("active", state.room?.key === c.id);
      b.addEventListener("click", () => openChannel(c.id));
      sideList.appendChild(b);
    }
  } else {
    sideTitle.textContent = "Direct Messages";
    const convs = [...state.dmConvs].sort((a, b) => (state.latest[b]?.time || 0) - (state.latest[a]?.time || 0));
    if (!convs.length) {
      const p = document.createElement("p");
      p.className = "cx-side-empty";
      p.textContent = "No conversations yet.";
      sideList.appendChild(p);
    }
    for (const convId of convs) {
      const other = otherOf(convId, myUid());
      const b = document.createElement("button");
      b.className = "cx-item cx-dm";
      b.dataset.room = convId;
      b.innerHTML = `<span class="cx-avatar"><span class="cx-avatar-img"></span><i class="cx-status"></i></span><span class="cx-dm-text"><b></b><small></small></span>`;
      const av = b.querySelector(".cx-avatar-img");
      const name = b.querySelector("b");
      const prev = b.querySelector("small");
      const dot = b.querySelector(".cx-status");
      fillAvatar(av, "", 16);
      const p = cachedProfile(other);
      const paint = (p) => {
        name.textContent = p.displayUsername || "Unknown";
        name.style.color = nameColorOf(p);
        fillAvatar(av, p.pfp, 16);
      };
      if (p) paint(p);
      else watchProfile(other, paint);
      dot.classList.toggle("online", !!state.presence[other]?.online);
      prev.textContent = state.latest[convId]?.text || "";
      b.classList.toggle("active", state.room?.key === convId);
      b.addEventListener("click", () => openDMConv(convId));
      sideList.appendChild(b);
    }
  }
  renderUnread();
}

function renderHeader(room) {
  const t = state.tab;
  t.querySelector(".cx-room-icon").innerHTML = room.kind === "channel" ? icon("hash", 22) : ico("at", 22);
  t.querySelector(".cx-room-name").textContent = room.name;
  t.querySelector(".cx-room-topic").textContent = room.topic || "";
  els().input.placeholder = room.kind === "channel" ? `Message #${room.name}` : `Message @${room.name}`;
}

function renderMembers() {
  if (!state.tab) return;
  const { members } = els();
  const room = state.room;
  let uids = [...new Set([...state.members, ...Object.keys(state.presence)])];
  if (room?.kind === "dm") uids = room.convId.split("_");
  // Skip accounts with no profile (deleted accounts leave nothing to show).
  uids = uids.filter((u) => {
    const p = cachedProfile(u);
    return !p || p.displayUsername;
  });
  const online = uids.filter((u) => state.presence[u]?.online);
  const offline = uids.filter((u) => !state.presence[u]?.online);
  const byName = (a, b) =>
    (cachedProfile(a)?.displayUsername || "~").localeCompare(cachedProfile(b)?.displayUsername || "~");
  members.replaceChildren();
  const group = (label, list, cls) => {
    if (!list.length) return;
    const h = document.createElement("p");
    h.className = "cx-cat";
    h.textContent = `${label} — ${list.length}`;
    members.appendChild(h);
    for (const uid of list.sort(byName)) {
      const b = document.createElement("button");
      b.className = `cx-item cx-member ${cls}`;
      b.innerHTML = `<span class="cx-avatar"><span class="cx-avatar-img"></span><i class="cx-status${cls === "on" ? " online" : ""}"></i></span><b></b>`;
      const av = b.querySelector(".cx-avatar-img");
      const name = b.querySelector("b");
      const p = cachedProfile(uid);
      if (p) {
        name.textContent = p.displayUsername || "Unknown";
        name.style.color = nameColorOf(p);
        fillAvatar(av, p.pfp, 16);
      } else {
        name.textContent = "…";
        fillAvatar(av, "", 16);
        watchProfile(uid, queueMembers);
      }
      if (cls !== "on" && state.presence[uid]?.lastSeen) b.title = `Last seen ${stamp(state.presence[uid].lastSeen)}`;
      b.addEventListener("click", () => showProfileModal(uid));
      members.appendChild(b);
    }
  };
  group("Online", online, "on");
  group("Offline", offline, "off");
}
let membersRaf = null;
function queueMembers() {
  if (membersRaf) return;
  membersRaf = requestAnimationFrame(() => {
    membersRaf = null;
    renderMembers();
  });
}

function renderReplyBar(room) {
  const bar = state.tab.querySelector(".cx-replying");
  bar.hidden = !room.replyTo;
  if (room.replyTo) bar.querySelector(".cx-replying-name").textContent = room.replyTo.name || "someone";
}

function setMode(mode) {
  state.mode = mode;
  const { root } = els();
  root.dataset.mode = mode;
  state.tab.querySelectorAll("[data-mode-btn]").forEach((b) => b.classList.toggle("active", b.dataset.modeBtn === mode));
  renderSidebar();
}

// ---------------------------------------------------------------------------
// Opening rooms

function switchRoom(room) {
  if (state.room) state.room.close();
  closePicker();
  state.room = room;
  const { root, messages, input } = els();
  root.classList.remove("show-side");
  root.querySelector(".cx-empty").hidden = true;
  root.querySelector(".cx-compose").hidden = false;
  messages.replaceChildren();
  input.value = "";
  autoGrow(input);
  updateCount();
  renderHeader(room);
  renderReplyBar(room);
  renderTyping();
  renderSidebar();
  renderMembers();
  room.open().then(() => markRead(room));
}

function openChannel(id) {
  const c = CHANNELS.find((x) => x.id === id) || CHANNELS[0];
  state.lastChannel = c.id;
  if (state.mode !== "server") setMode("server");
  if (state.room?.key === c.id) return;
  switchRoom(
    new Room({ kind: "channel", key: c.id, path: `messages/${c.id}`, typingPath: `typing/channels/${c.id}`, name: c.name, topic: c.topic }),
  );
}

function openDMConv(convId) {
  const me = myUid();
  const other = otherOf(convId, me);
  state.lastDM = convId;
  if (state.mode !== "dms") setMode("dms");
  if (state.room?.key === convId) return;
  const room = new Room({
    kind: "dm",
    key: convId,
    convId,
    otherUid: other,
    path: `dms/${convId}/messages`,
    typingPath: `typing/dms/${convId}`,
    name: cachedProfile(other)?.displayUsername || "…",
    topic: "",
  });
  watchProfile(other, (p) => {
    room.name = p.displayUsername || "Unknown";
    if (state.room === room) renderHeader(room);
  });
  switchRoom(room);
}

function showDMEmpty() {
  if (state.room) state.room.close();
  state.room = null;
  const { root, messages } = els();
  messages.replaceChildren();
  root.querySelector(".cx-empty").hidden = false;
  root.querySelector(".cx-compose").hidden = true;
  state.tab.querySelector(".cx-room-icon").innerHTML = ico("at", 22);
  state.tab.querySelector(".cx-room-name").textContent = "Direct Messages";
  state.tab.querySelector(".cx-room-topic").textContent = "";
  renderMembers();
}

// ---------------------------------------------------------------------------
// Composer

function autoGrow(ta) {
  ta.style.height = "auto";
  ta.style.height = `${Math.min(ta.scrollHeight, 220)}px`;
}

function updateCount() {
  const { input } = els();
  const count = state.tab.querySelector(".cx-count");
  const left = MAX_LEN - input.value.length;
  count.hidden = left > 100;
  count.textContent = left;
  count.classList.toggle("low", left < 20);
}

function wireComposer() {
  const { input } = els();
  const send = state.tab.querySelector(".cx-send");
  let sending = false;
  const submit = async () => {
    const room = state.room;
    const text = input.value.trim();
    if (!room || !text || sending) return;
    sending = true;
    input.value = "";
    autoGrow(input);
    updateCount();
    try {
      await sendMessage(room, text.slice(0, MAX_LEN));
    } catch (err) {
      console.error(err);
      input.value = text;
      autoGrow(input);
    } finally {
      sending = false;
      input.focus();
    }
  };
  send.addEventListener("click", submit);
  input.addEventListener("input", () => {
    autoGrow(input);
    updateCount();
    if (input.value.trim()) noteTyping(state.room);
    else stopTyping(state.room);
  });
  input.addEventListener("keydown", (e) => {
    const room = state.room;
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      submit();
    } else if (e.key === "Escape" && room?.replyTo) {
      room.replyTo = null;
      renderReplyBar(room);
      room.render();
    } else if (e.key === "ArrowUp" && !input.value && room) {
      // Edit your last message, like the desktop chat apps do.
      const mine = room.sorted().filter((m) => m.uid === myUid());
      const last = mine[mine.length - 1];
      if (last) {
        e.preventDefault();
        startEdit(room, last);
      }
    }
  });
  state.tab.querySelector(".cx-replying button").addEventListener("click", () => {
    if (!state.room) return;
    state.room.replyTo = null;
    renderReplyBar(state.room);
    state.room.render();
    input.focus();
  });
}

// ---------------------------------------------------------------------------
// Global listeners: presence, unread, DM list

// Called from main.js as soon as the user signs in.
export function startDMListener(user) {
  if (state.offs.length) return;
  const me = user.uid;

  // DM conversations
  const userDMs = db.ref(`user_dms/${me}`);
  const onConv = (snap) => addConv(snap.key);
  userDMs.on("child_added", onConv, () => {});
  state.offs.push(() => userDMs.off("child_added", onConv));

  // Last-read times
  const lr = db.ref(`last_read/${me}`);
  const onLR = (snap) => {
    state.lastRead = { ...state.lastRead, ...(snap.val() || {}) };
    renderUnread();
  };
  lr.on("value", onLR, () => {});
  state.offs.push(() => lr.off("value", onLR));

  // Latest message per channel, for unread dots
  for (const c of CHANNELS) {
    const q = db.ref(`messages/${c.id}`).orderByChild("time").limitToLast(1);
    const fn = (snap) => {
      const v = snap.val();
      if (!v) return;
      state.latest[c.id] = { time: v.time, uid: v.uid };
      if (state.room?.key === c.id) markRead(state.room);
      renderUnread();
    };
    q.on("child_added", fn, () => {});
    state.offs.push(() => q.off("child_added", fn));
  }

  // Presence: one entry per open tab under presence/{uid}/connections
  const connected = db.ref(".info/connected");
  const presenceRef = db.ref(`presence/${me}`);
  const onConn = (snap) => {
    if (snap.val() !== true) return;
    const conn = presenceRef.child("connections").push();
    state.myConnRef = conn;
    conn.onDisconnect().remove();
    presenceRef.child("lastSeen").onDisconnect().set(TIMESTAMP);
    conn.set(true).catch(() => {});
    presenceRef.child("lastSeen").set(TIMESTAMP).catch(() => {});
  };
  connected.on("value", onConn);
  state.offs.push(() => connected.off("value", onConn));

  // Member directory: everyone adds themselves on sign-in, so the list fills
  // itself as people open the site. Only uids are stored here, never emails.
  db.ref(`members/${me}`).set(true).catch(() => {});
  const membersRef = db.ref("members");
  const onMembers = (snap) => {
    state.members = new Set(Object.keys(snap.val() || {}));
    queueMembers();
  };
  membersRef.on("value", onMembers, () => {});
  state.offs.push(() => membersRef.off("value", onMembers));

  const all = db.ref("presence");
  const onPresence = (snap) => {
    const out = {};
    snap.forEach((s) => {
      const v = s.val() || {};
      out[s.key] = { online: !!v.connections, lastSeen: v.lastSeen || 0 };
    });
    state.presence = out;
    queueMembers();
    if (state.tab && state.mode === "dms") renderSidebar();
  };
  all.on("value", onPresence, () => {});
  state.offs.push(() => all.off("value", onPresence));

  // Keep the signed-in user's own profile cached for mentions and the user panel.
  state.offs.push(watchProfile(me, paintMe));

  const onVis = () => {
    if (!document.hidden && state.room) markRead(state.room);
  };
  document.addEventListener("visibilitychange", onVis);
  state.offs.push(() => document.removeEventListener("visibilitychange", onVis));
}

function addConv(convId) {
  const me = myUid();
  if (!me || !isParticipant(convId, me) || state.dmConvs.has(convId)) return;
  state.dmConvs.add(convId);
  const ref = db.ref(`dms/${convId}`);
  const fns = ["lastTime", "lastMessage", "lastUid"].map((k) => {
    const r = ref.child(k);
    const fn = (s) => {
      const cur = state.latest[convId] || { time: 0, uid: null, text: "" };
      if (k === "lastTime") cur.time = s.val() || 0;
      if (k === "lastMessage") cur.text = s.val() || "";
      if (k === "lastUid") cur.uid = s.val();
      state.latest[convId] = cur;
      if (state.room?.key === convId) markRead(state.room);
      queueSidebar();
    };
    r.on("value", fn, () => {});
    return () => r.off("value", fn);
  });
  state.offs.push(...fns);
  queueSidebar();
}

let sideRaf = null;
function queueSidebar() {
  if (!state.tab || sideRaf) return;
  sideRaf = requestAnimationFrame(() => {
    sideRaf = null;
    if (state.mode === "dms") renderSidebar();
    else renderUnread();
  });
}

function paintMe(p) {
  if (!state.tab) return;
  const me = state.tab.querySelector("#cx-me");
  const name = me.querySelector(".cx-me-name");
  name.textContent = p.displayUsername || session.username || "You";
  name.style.color = nameColorOf(p);
  fillAvatar(me.querySelector(".cx-avatar-img"), p.pfp, 16);
}

// Mark this tab offline before signing out, while the write is still allowed.
export async function goOffline() {
  const me = myUid();
  if (!me) return;
  await Promise.all([
    state.myConnRef?.remove(),
    db.ref(`presence/${me}/lastSeen`).set(TIMESTAMP),
    state.room ? stopTyping(state.room) : null,
  ]).catch(() => {});
}

// ---------------------------------------------------------------------------
// Tab wiring

// Wire up the chat tab. `goToChat` switches the app to the chat tab.
export function setupChatTab(tab, goToChat) {
  state.tab = tab;
  setOpenDMHandler(async (otherUid) => {
    const me = myUid();
    if (!me || otherUid === me) return;
    const convId = [me, otherUid].sort().join("_");
    await db.ref(`dms/${convId}/participants`).update({ [me]: true, [otherUid]: true });
    await Promise.all([
      db.ref(`user_dms/${me}/${convId}`).set(true),
      db.ref(`user_dms/${otherUid}/${convId}`).set(true),
    ]);
    closeProfileModal();
    goToChat();
    addConv(convId);
    openDMConv(convId);
  });
}

let started = false;
// First time the chat tab is shown.
export function initChatTab(tab) {
  state.tab = tab;
  if (started) return;
  started = true;
  const root = tab.querySelector(".cx");

  tab.querySelectorAll("[data-mode-btn]").forEach((b) =>
    b.addEventListener("click", () => {
      if (b.dataset.modeBtn === "server") openChannel(state.lastChannel);
      else {
        setMode("dms");
        const first = state.lastDM || [...state.dmConvs].sort((a, b) => (state.latest[b]?.time || 0) - (state.latest[a]?.time || 0))[0];
        if (first) openDMConv(first);
        else showDMEmpty();
      }
    }),
  );
  tab.querySelector(".cx-menu-btn").addEventListener("click", () => root.classList.toggle("show-side"));
  tab.querySelector(".cx-members-btn").addEventListener("click", (e) => {
    const hide = root.classList.toggle(window.innerWidth <= 1100 ? "show-members" : "hide-members");
    e.currentTarget.classList.toggle("active", window.innerWidth <= 1100 ? hide : !hide);
  });
  tab.querySelector(".cx-scrim").addEventListener("click", () => root.classList.remove("show-side", "show-members"));
  tab.querySelector(".cx-me-who").addEventListener("click", () => (location.hash = "#/profile"));

  const scroller = tab.querySelector("#cx-scroller");
  scroller.addEventListener("scroll", () => {
    if (scroller.scrollTop < 200) state.room?.loadOlder();
  });

  wireComposer();
  const p = cachedProfile(myUid());
  if (p) paintMe(p);

  // Re-check stale typing entries every few seconds.
  typingTimer = setInterval(renderTyping, 3000);

  setMode("server");
  openChannel(state.lastChannel);
}

// Called each time the chat tab is shown.
export function onChatShown() {
  if (state.room) markRead(state.room);
  renderUnread();
}

// Detach every chat listener on sign-out.
export function resetChat() {
  if (state.room) state.room.close();
  state.room = null;
  state.offs.splice(0).forEach((off) => off());
  clearInterval(typingTimer);
  closePicker();
  closeProfileModal();
  clearProfileCache();
  setOpenDMHandler(null);
  Object.assign(state, {
    tab: null,
    mode: "server",
    lastChannel: "universal",
    lastDM: null,
    lastRead: {},
    latest: {},
    dmConvs: new Set(),
    presence: {},
    members: new Set(),
    myConnRef: null,
  });
  started = false;
}

// Kept for older imports.
export { makePfpPlaceholder };
