// Profile popup and a small cache of public profiles used across the chat.
import { auth, db, DEFAULT_NAME_COLOR } from "./firebase.js";
import { makePfpPlaceholder } from "./util.js";

let profileModalRef = null;
let profileModalCb = null;
let openDMHandler = null;

// The chat registers how to open a DM so the popup's Message button works anywhere.
export function setOpenDMHandler(fn) {
  openDMHandler = fn;
}

export function openDM(uid) {
  if (openDMHandler) openDMHandler(uid);
}

export function closeProfileModal() {
  const modal = document.getElementById("profile-modal-overlay");
  if (modal) modal.classList.remove("open");
  if (profileModalRef && profileModalCb) {
    profileModalRef.off("value", profileModalCb);
    profileModalRef = null;
    profileModalCb = null;
  }
}

// ---- profile cache ----
const cache = new Map(); // uid -> { data, promise, subs:Set }

// Live profile for a uid. cb(profile) runs now if cached and on every change.
export function watchProfile(uid, cb) {
  let entry = cache.get(uid);
  if (!entry) {
    entry = { data: null, subs: new Set(), ref: db.ref(`profiles/${uid}`) };
    cache.set(uid, entry);
    entry.listener = entry.ref.on(
      "value",
      (snap) => {
        entry.data = snap.val() || {};
        entry.subs.forEach((fn) => fn(entry.data));
      },
      () => {},
    );
  }
  entry.subs.add(cb);
  if (entry.data) cb(entry.data);
  return () => entry.subs.delete(cb);
}

export function cachedProfile(uid) {
  return cache.get(uid)?.data || null;
}

export function clearProfileCache() {
  for (const entry of cache.values()) entry.ref.off("value", entry.listener);
  cache.clear();
}

export const nameColorOf = (p) => (p && p.nameColor) || DEFAULT_NAME_COLOR;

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

    const closeModal = closeProfileModal;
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
