// Chat tab: universal room, direct messages, and the profile popup.
import { auth, db, session, TIMESTAMP } from "./firebase.js";
import { initParticles } from "./particles.js";
import { makePfpPlaceholder } from "./util.js";

// dm state
let openDMHandler = null;
let activeDMConvId = null;
let activeDMRef = null;
let activeDMCallback = null;
let dmGeneration = 0;
let currentDMLoadOlder = null;
let dmScrollListenerAdded = false;
let userDMsRef = null;
let pendingDMs = [];
let activeDMBaseRef = null;

// profile modal listener
let profileModalRef = null;
let profileModalCb = null;

export function openDM(uid) {
  if (openDMHandler) openDMHandler(uid);
}

export function appendMessage(container, msg, autoScroll, prepend = false) {
  const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 80;

  const wrap = document.createElement("div");
  wrap.className = "chat-message";
  if (msg._key) wrap.dataset.msgKey = msg._key;

  const pfpWrap = document.createElement("div");
  pfpWrap.className = "msg-pfp-wrap";
  if (msg.uid) {
    pfpWrap.classList.add("clickable");
    pfpWrap.addEventListener("click", () => showProfileModal(msg.uid));
  }
  if (msg.pfp) {
    const img = document.createElement("img");
    img.className = "msg-pfp";
    img.src = msg.pfp;
    img.alt = "";
    const ph = makePfpPlaceholder();
    ph.style.display = "none";
    img.onerror = () => {
      img.style.display = "none";
      ph.style.display = "";
    };
    pfpWrap.appendChild(img);
    pfpWrap.appendChild(ph);
  } else {
    pfpWrap.appendChild(makePfpPlaceholder());
  }

  const body = document.createElement("div");
  body.className = "msg-body";
  const header = document.createElement("div");
  header.className = "msg-header";

  const nameEl = document.createElement("span");
  nameEl.className = "msg-username";
  nameEl.style.color = msg.nameColor || "#d24cff";
  nameEl.textContent = msg.displayUsername || "Anonymous";
  if (msg.uid) {
    nameEl.classList.add("clickable");
    nameEl.addEventListener("click", () => showProfileModal(msg.uid));
  }

  const timeEl = document.createElement("span");
  timeEl.className = "msg-time";
  timeEl.textContent = msg.time
    ? new Date(msg.time).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  header.appendChild(nameEl);
  header.appendChild(timeEl);

  const textEl = document.createElement("p");
  textEl.className = "msg-text";
  textEl.textContent = msg.text || "";

  body.appendChild(header);
  body.appendChild(textEl);
  wrap.appendChild(pfpWrap);
  wrap.appendChild(body);

  if (session.isAdmin && msg._refPath) {
    const delBtn = document.createElement("button");
    delBtn.className = "msg-delete-btn";
    delBtn.title = "Delete";
    delBtn.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';
    delBtn.addEventListener("click", () => db.ref(msg._refPath).remove().catch(console.error));
    wrap.appendChild(delBtn);
  }

  if (prepend) {
    container.insertBefore(wrap, container.firstChild);
  } else {
    container.appendChild(wrap);
    if (autoScroll || nearBottom) container.scrollTop = container.scrollHeight;
  }
}

export function showProfileModal(uid) {
  let modal = document.getElementById("profile-modal-overlay");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "profile-modal-overlay";
    modal.innerHTML = `
            <div id="profile-modal-card">
                <button id="profile-modal-close"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
                <div id="profile-modal-pfp"></div>
                <div id="profile-modal-name-wrap">
                    <p id="profile-modal-name"></p>
                    <div id="profile-modal-history-tip">
                        <p class="history-tip-label">Past usernames</p>
                        <div id="profile-modal-history-list"></div>
                    </div>
                </div>
                <p id="profile-modal-bio"></p>
                <button id="profile-modal-msg" style="display:none">Message</button>
            </div>
        `;
    document.body.appendChild(modal);

    function closeModal() {
      modal.classList.remove("open");
      if (profileModalRef && profileModalCb) {
        profileModalRef.off("value", profileModalCb);
        profileModalRef = null;
        profileModalCb = null;
      }
    }
    modal.querySelector("#profile-modal-close").addEventListener("click", closeModal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeModal();
    });
  }

  // Detach any previous live listener before opening a different profile
  if (profileModalRef && profileModalCb) {
    profileModalRef.off("value", profileModalCb);
    profileModalRef = null;
    profileModalCb = null;
  }

  const pfpEl = modal.querySelector("#profile-modal-pfp");
  const nameEl = modal.querySelector("#profile-modal-name");
  const nameWrap = modal.querySelector("#profile-modal-name-wrap");
  const historyList = modal.querySelector("#profile-modal-history-list");
  const bioEl = modal.querySelector("#profile-modal-bio");
  const msgBtn = modal.querySelector("#profile-modal-msg");

  pfpEl.innerHTML = "";
  pfpEl.appendChild(makePfpPlaceholder());
  nameEl.textContent = "—";
  nameEl.style.color = "#d24cff";
  nameWrap.classList.remove("has-history");
  historyList.innerHTML = "";
  bioEl.textContent = "";

  const isOwn = auth.currentUser && uid === auth.currentUser.uid;
  msgBtn.style.display = isOwn ? "none" : "";
  msgBtn.onclick = () => openDM(uid);

  modal.classList.add("open");

  profileModalCb = (snap) => {
    if (!snap.exists()) return;
    const p = snap.val();
    nameEl.textContent = p.displayUsername || "—";
    nameEl.style.color = p.nameColor || "#d24cff";
    bioEl.textContent = p.bio || "";

    const history = Array.isArray(p.usernameHistory) ? p.usernameHistory : [];
    const past = [...history].reverse().filter((u) => u !== p.displayUsername);
    historyList.innerHTML = "";
    nameWrap.classList.remove("has-history");
    if (past.length) {
      past.forEach((name) => {
        const el = document.createElement("p");
        el.className = "history-tip-name";
        el.textContent = name;
        historyList.appendChild(el);
      });
      nameWrap.classList.add("has-history");
    }

    pfpEl.innerHTML = "";
    if (p.pfp) {
      const img = document.createElement("img");
      img.src = p.pfp;
      img.style.cssText = "width:100%;height:100%;object-fit:cover;border-radius:50%;";
      img.onerror = () => {
        img.remove();
        pfpEl.appendChild(makePfpPlaceholder());
      };
      pfpEl.appendChild(img);
    } else {
      pfpEl.appendChild(makePfpPlaceholder());
    }
  };
  profileModalRef = db.ref(`profiles/${uid}`);
  profileModalRef.on("value", profileModalCb);
}

async function initUniversalChat(tab) {
  const messagesEl = tab.querySelector("#universal-messages");
  const input = tab.querySelector("#universal-input");
  const sendBtn = tab.querySelector("#universal-send");
  const baseRef = db.ref("messages/universal");

  const seenKeys = new Set();
  let oldestTime = Infinity;
  let newestTime = 0;
  let loadingMore = false;
  let noMore = false;

  async function loadOlder() {
    if (loadingMore || noMore || oldestTime === Infinity) return;
    loadingMore = true;
    const loader = document.createElement("p");
    loader.id = "universal-loader";
    loader.textContent = "· · ·";
    messagesEl.insertBefore(loader, messagesEl.firstChild);
    try {
      const snap = await baseRef.orderByChild("time").endBefore(oldestTime).limitToLast(50).get();
      const msgs = [];
      snap.forEach((s) => msgs.push({ key: s.key, val: s.val() }));
      loader.remove();
      if (!msgs.length) {
        noMore = true;
        return;
      }
      const prevH = messagesEl.scrollHeight;
      msgs.reverse().forEach(({ key, val }) => {
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        if (val.time < oldestTime) oldestTime = val.time;
        val._key = key;
        val._refPath = `messages/universal/${key}`;
        appendMessage(messagesEl, val, false, true);
      });
      messagesEl.scrollTop = messagesEl.scrollHeight - prevH;
    } finally {
      loadingMore = false;
    }
  }

  const histSnap = await baseRef.orderByChild("time").limitToLast(50).get();
  histSnap.forEach((s) => {
    seenKeys.add(s.key);
    const v = s.val();
    if (v.time < oldestTime) oldestTime = v.time;
    if (v.time > newestTime) newestTime = v.time;
    v._key = s.key;
    v._refPath = `messages/universal/${s.key}`;
    appendMessage(messagesEl, v, false);
  });
  messagesEl.scrollTop = messagesEl.scrollHeight;

  baseRef
    .orderByChild("time")
    .startAt(newestTime + 1)
    .on("child_added", (snap) => {
      if (seenKeys.has(snap.key)) return;
      seenKeys.add(snap.key);
      const v = snap.val();
      v._key = snap.key;
      v._refPath = `messages/universal/${snap.key}`;
      appendMessage(messagesEl, v, true);
    });

  baseRef.on("child_removed", (snap) => {
    const el = messagesEl.querySelector(`[data-msg-key="${snap.key}"]`);
    if (el) el.remove();
    seenKeys.delete(snap.key);
  });

  messagesEl.addEventListener("scroll", () => {
    if (messagesEl.scrollTop < 60) loadOlder();
  });

  async function sendMessage() {
    const text = input.value.trim();
    if (!text || !auth.currentUser) return;
    input.value = "";
    sendBtn.disabled = true;
    try {
      const uid = auth.currentUser.uid;
      const ps = await db.ref(`profiles/${uid}`).get();
      const p = ps.val() || {};
      await baseRef.push({
        uid,
        displayUsername: p.displayUsername || session.username || "Anonymous",
        nameColor: p.nameColor || "#d24cff",
        pfp: p.pfp || "",
        text,
        time: TIMESTAMP,
      });
    } catch (err) {
      console.error(err);
      input.value = text;
    } finally {
      sendBtn.disabled = false;
      input.focus();
    }
  }

  sendBtn.addEventListener("click", sendMessage);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      sendMessage();
    }
  });
}

// direct messages
function initDMs(tab) {
  const sidebar = tab.querySelector("#dm-sidebar");
  // Flush any conversations that arrived before the chat tab was opened
  const toFlush = pendingDMs.splice(0);
  for (const { convId, otherUid } of toFlush) {
    addDMSidebarItem(sidebar, convId, otherUid, tab);
  }
  // The user_dms listener is already running from onAuthStateChanged;
  // future child_added events will find #dm-sidebar in DOM directly.
}

async function addDMSidebarItem(sidebar, convId, otherUid, tab) {
  if (sidebar.querySelector(`[data-conv="${convId}"]`)) return;

  const placeholder = sidebar.querySelector(".chat-placeholder-text");
  if (placeholder) placeholder.remove();

  const item = document.createElement("div");
  item.className = "dm-sidebar-item";
  item.dataset.conv = convId;

  const pfpEl = document.createElement("div");
  pfpEl.className = "dm-item-pfp";
  pfpEl.appendChild(makePfpPlaceholder());

  const infoEl = document.createElement("div");
  infoEl.className = "dm-item-info";
  const nameEl = document.createElement("p");
  nameEl.className = "dm-item-name";
  nameEl.textContent = "...";
  const previewEl = document.createElement("p");
  previewEl.className = "dm-item-preview";
  infoEl.appendChild(nameEl);
  infoEl.appendChild(previewEl);
  item.appendChild(pfpEl);
  item.appendChild(infoEl);
  sidebar.appendChild(item);

  db.ref(`profiles/${otherUid}`)
    .get()
    .then((snap) => {
      const p = snap.val() || {};
      nameEl.textContent = p.displayUsername || "Unknown";
      nameEl.style.color = p.nameColor || "#d24cff";
      if (p.pfp) {
        const img = document.createElement("img");
        img.src = p.pfp;
        img.style.cssText = "width:100%;height:100%;object-fit:cover;";
        img.onerror = () => {
          img.remove();
          pfpEl.appendChild(makePfpPlaceholder());
        };
        pfpEl.innerHTML = "";
        pfpEl.appendChild(img);
      }
    });

  db.ref(`dms/${convId}/lastMessage`).on("value", (snap) => {
    previewEl.textContent = snap.val() || "";
  });

  item.addEventListener("click", () => {
    sidebar.querySelectorAll(".dm-sidebar-item").forEach((i) => i.classList.remove("active"));
    item.classList.add("active");
    activeDMConvId = convId;
    loadDMConversation(convId, otherUid, tab);
  });

  if (activeDMConvId === convId) item.classList.add("active");
}

function loadDMConversation(convId, otherUid, tab) {
  const gen = ++dmGeneration;
  if (activeDMRef && activeDMCallback) {
    activeDMRef.off("child_added", activeDMCallback);
    activeDMRef = null;
    activeDMCallback = null;
  }
  if (activeDMBaseRef) {
    activeDMBaseRef.off("child_removed");
    activeDMBaseRef = null;
  }

  const emptyEl = tab.querySelector("#dm-empty");
  const convEl = tab.querySelector("#dm-conversation");
  const messagesEl = tab.querySelector("#dm-messages");

  emptyEl.style.display = "none";
  convEl.style.display = "";
  messagesEl.innerHTML = "";
  currentDMLoadOlder = null;

  const oldInput = tab.querySelector("#dm-input");
  const oldSend = tab.querySelector("#dm-send");
  const newInput = oldInput.cloneNode(true);
  const newSend = oldSend.cloneNode(true);
  oldInput.replaceWith(newInput);
  oldSend.replaceWith(newSend);

  const baseRef = db.ref(`dms/${convId}/messages`);
  const seenKeys = new Set();
  let oldestTime = Infinity;
  let newestTime = 0;
  let loadingMore = false;
  let noMore = false;

  async function loadOlder() {
    if (loadingMore || noMore || oldestTime === Infinity) return;
    loadingMore = true;
    const loader = document.createElement("p");
    loader.className = "dm-loader";
    loader.textContent = "· · ·";
    messagesEl.insertBefore(loader, messagesEl.firstChild);
    try {
      const snap = await baseRef.orderByChild("time").endBefore(oldestTime).limitToLast(50).get();
      const msgs = [];
      snap.forEach((s) => msgs.push({ key: s.key, val: s.val() }));
      loader.remove();
      if (!msgs.length) {
        noMore = true;
        return;
      }
      const prevH = messagesEl.scrollHeight;
      msgs.reverse().forEach(({ key, val }) => {
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        if (val.time < oldestTime) oldestTime = val.time;
        val._key = key;
        val._refPath = `dms/${convId}/messages/${key}`;
        appendMessage(messagesEl, val, false, true);
      });
      messagesEl.scrollTop = messagesEl.scrollHeight - prevH;
    } finally {
      loadingMore = false;
    }
  }

  if (!dmScrollListenerAdded) {
    dmScrollListenerAdded = true;
    messagesEl.addEventListener("scroll", () => {
      if (messagesEl.scrollTop < 60 && currentDMLoadOlder) currentDMLoadOlder();
    });
  }
  currentDMLoadOlder = loadOlder;

  baseRef
    .orderByChild("time")
    .limitToLast(50)
    .get()
    .then((histSnap) => {
      if (gen !== dmGeneration) return;
      histSnap.forEach((s) => {
        seenKeys.add(s.key);
        const v = s.val();
        if (v.time < oldestTime) oldestTime = v.time;
        if (v.time > newestTime) newestTime = v.time;
        v._key = s.key;
        v._refPath = `dms/${convId}/messages/${s.key}`;
        appendMessage(messagesEl, v, false);
      });
      messagesEl.scrollTop = messagesEl.scrollHeight;

      const liveRef = db
        .ref(`dms/${convId}/messages`)
        .orderByChild("time")
        .startAt(newestTime + 1);
      const cb = (snap) => {
        if (seenKeys.has(snap.key)) return;
        seenKeys.add(snap.key);
        const v = snap.val();
        v._key = snap.key;
        v._refPath = `dms/${convId}/messages/${snap.key}`;
        appendMessage(messagesEl, v, true);
      };
      activeDMRef = liveRef;
      activeDMCallback = cb;
      liveRef.on("child_added", cb);

      activeDMBaseRef = baseRef;
      baseRef.on("child_removed", (snap) => {
        const el = messagesEl.querySelector(`[data-msg-key="${snap.key}"]`);
        if (el) el.remove();
        seenKeys.delete(snap.key);
      });
    });

  async function sendDM() {
    const text = newInput.value.trim();
    if (!text || !auth.currentUser) return;
    newInput.value = "";
    newSend.disabled = true;
    try {
      const uid = auth.currentUser.uid;
      const ps = await db.ref(`profiles/${uid}`).get();
      const p = ps.val() || {};
      await baseRef.push({
        uid,
        displayUsername: p.displayUsername || session.username || "Anonymous",
        nameColor: p.nameColor || "#d24cff",
        pfp: p.pfp || "",
        text,
        time: TIMESTAMP,
      });
      await db.ref(`dms/${convId}`).update({
        lastMessage: text,
        lastTime: TIMESTAMP,
      });
    } catch (err) {
      console.error(err);
      newInput.value = text;
    } finally {
      newSend.disabled = false;
      newInput.focus();
    }
  }

  newSend.addEventListener("click", sendDM);
  newInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      sendDM();
    }
  });
  newInput.focus();
}

// Markup for the chat tab.
export const CHAT_TAB_HTML = `
        <div id="chat-panel">
            <div id="chat-header">
                <div id="chat-header-content">
                    <div id="chat-subnav">
                        <button class="chat-subnav-btn active" data-view="universal">
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                            Universal
                        </button>
                        <button class="chat-subnav-btn" data-view="dms">
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
                            Direct Messages
                        </button>
                    </div>
                </div>
            </div>
            <div id="chat-body">
                <div class="chat-view active" id="chat-view-universal">
                    <div id="universal-messages"></div>
                    <div id="universal-input-bar">
                        <input id="universal-input" type="text" placeholder="Say something..." maxlength="500" autocomplete="off">
                        <button id="universal-send">
                            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.111z"/></svg>
                        </button>
                    </div>
                </div>
                <div class="chat-view" id="chat-view-dms">
                    <div id="dm-layout">
                        <div id="dm-sidebar">
                            <p class="chat-placeholder-text">No conversations yet.</p>
                        </div>
                        <div id="dm-main">
                            <div id="dm-empty">
                                <p class="chat-placeholder-text">Select a conversation to start chatting.</p>
                            </div>
                            <div id="dm-conversation" style="display:none">
                                <div id="dm-messages"></div>
                                <div id="dm-input-bar">
                                    <input id="dm-input" type="text" placeholder="Message..." maxlength="500" autocomplete="off">
                                    <button id="dm-send">
                                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.111z"/></svg>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
`;

// Wire up the chat tab. `goToChat` switches the app to the chat tab.
export function setupChatTab(tab, goToChat) {
  tab.querySelectorAll(".chat-subnav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      tab.querySelectorAll(".chat-subnav-btn").forEach((b) => b.classList.remove("active"));
      tab.querySelectorAll(".chat-view").forEach((v) => v.classList.remove("active"));
      btn.classList.add("active");
      tab.querySelector(`#chat-view-${btn.dataset.view}`).classList.add("active");
    });
  });

  openDMHandler = async (otherUid) => {
    const myUid = auth.currentUser?.uid;
    if (!myUid) return;
    const convId = [myUid, otherUid].sort().join("_");
    await db.ref(`dms/${convId}/participants`).update({ [myUid]: true, [otherUid]: true });
    db.ref(`user_dms/${myUid}/${convId}`).set(true);
    db.ref(`user_dms/${otherUid}/${convId}`).set(true);
    const modal = document.getElementById("profile-modal-overlay");
    if (modal) modal.classList.remove("open");
    goToChat();
    tab.querySelector('[data-view="dms"]').click();
    activeDMConvId = convId;
    loadDMConversation(convId, otherUid, tab);
  };
}

// First time the chat tab is shown.
export function initChatTab(tab) {
  initParticles(tab.querySelector("#chat-header"), {
    count: 25,
    connectDist: 80,
    mouseDist: 100,
  });
  initUniversalChat(tab);
  initDMs(tab);
}

// Start listening for new DM conversations as soon as the user signs in,
// not only once the chat tab is opened.
export function startDMListener(user) {
  if (userDMsRef) return;
  const myUid = user.uid;
  userDMsRef = db.ref(`user_dms/${myUid}`);
  userDMsRef.on("child_added", (snap) => {
    const convId = snap.key;
    const otherUid = convId.split("_").find((u) => u !== myUid) ?? convId.split("_")[0];
    const sidebar = document.querySelector("#dm-sidebar");
    const chatTabEl = document.querySelector("#chat-tab");
    if (sidebar && chatTabEl) {
      addDMSidebarItem(sidebar, convId, otherUid, chatTabEl);
    } else {
      pendingDMs.push({ convId, otherUid });
    }
  });
}

// Detach every chat listener on sign-out.
export function resetChat() {
  openDMHandler = null;
  activeDMConvId = null;
  if (activeDMRef && activeDMCallback) {
    activeDMRef.off("child_added", activeDMCallback);
    activeDMRef = null;
    activeDMCallback = null;
  }
  if (userDMsRef) {
    userDMsRef.off();
    userDMsRef = null;
  }
  if (activeDMBaseRef) {
    activeDMBaseRef.off("child_removed");
    activeDMBaseRef = null;
  }
  if (profileModalRef && profileModalCb) {
    profileModalRef.off("value", profileModalCb);
    profileModalRef = null;
    profileModalCb = null;
  }
  db.ref("messages/universal").off();
  pendingDMs = [];
  dmGeneration++;
  currentDMLoadOlder = null;
  dmScrollListenerAdded = false;
}
