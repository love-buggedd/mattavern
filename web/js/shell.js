// The signed-in app: top bar, tabs, hash routing and the shared overlays.
//
// Routes:  #/games  #/gas  #/groove        a game tab
//          #/games/<gameId>                that tab with the game window open
//          #/tools  #/tools/<toolId>       tools, optionally a specific one
//          #/chat   #/profile
import { auth, db, DEFAULT_NAME_COLOR } from "./firebase.js";
import { CATEGORIES, CATEGORY_IDS, gameById } from "./registry.js";
import { startRatings, stopRatings, markPlayed } from "./game-data.js";
import { buildCategoryTab } from "./catalogue.js";
import { openGameModal, closeGameModal } from "./game-modal.js";
import { initSearch } from "./search.js";
import { buildToolsTab } from "./tools/index.js";
import { CHAT_TAB_HTML, setupChatTab, initChatTab, onChatShown, goOffline } from "./chat.js";
import { PROFILE_TAB_HTML, initProfileTab } from "./profile.js";
import { icon, fillAvatar } from "./util.js";

const NAV = [
  ...CATEGORY_IDS.map((id) => ({ id, label: CATEGORIES[id].label })),
  { id: "tools", label: "Tools" },
  { id: "chat", label: "Chat" },
];

export function buildShell() {
  const root = document.createElement("div");
  root.id = "app";
  root.innerHTML = `
    <header id="topbar">
      <a class="brand" href="#/games" title="Mät Tavern">
        <img src="https://mattavern.netlify.app/assets/mattavern.png" alt="" onerror="this.remove()">
        <span>Mät Tavern</span>
      </a>
      <nav id="tabs" aria-label="Sections">
        ${NAV.map((n) => `<a class="tab-link" href="#/${n.id}" data-tab="${n.id}">${icon(n.id, 18)}<span>${n.label}</span></a>`).join("")}
      </nav>
      <div class="topbar-right">
        <button id="search-trigger" class="search-pill" title="Search (Ctrl K)">
          ${icon("search", 17)}<span>Search</span><kbd>Ctrl K</kbd>
        </button>
        <a id="profile-button" class="avatar-btn" href="#/profile" title="Profile"></a>
        <button id="logout-button" class="icon-btn" title="Log out">${icon("logout", 18)}</button>
      </div>
    </header>
    <main id="tab-container"></main>`;
  document.body.appendChild(root);

  const container = root.querySelector("#tab-container");
  const pages = new Map(); // id -> { el, onShow?, stop?, ... }
  const stops = [];

  // ---- pages ----
  for (const id of CATEGORY_IDS) {
    const page = buildCategoryTab(id);
    page.el.hidden = true;
    container.appendChild(page.el);
    pages.set(id, page);
    stops.push(page.stop);
  }

  const tools = buildToolsTab();
  tools.el.hidden = true;
  container.appendChild(tools.el);
  tools.bind((toolId) => navigate("tools", toolId));
  pages.set("tools", tools);

  const chatEl = document.createElement("div");
  chatEl.id = "chat-tab";
  chatEl.className = "page";
  chatEl.innerHTML = CHAT_TAB_HTML;
  chatEl.hidden = true;
  container.appendChild(chatEl);
  setupChatTab(chatEl, () => navigate("chat"));
  let chatStarted = false;
  pages.set("chat", {
    el: chatEl,
    onShow() {
      if (!chatStarted) {
        chatStarted = true;
        initChatTab(chatEl);
      }
      onChatShown();
    },
  });

  const profileEl = document.createElement("div");
  profileEl.className = "page";
  profileEl.innerHTML = PROFILE_TAB_HTML;
  profileEl.hidden = true;
  container.appendChild(profileEl);
  let profileStarted = false;
  pages.set("profile", {
    el: profileEl,
    onShow() {
      if (!profileStarted) {
        profileStarted = true;
        initProfileTab(profileEl, refreshAvatar);
      }
    },
  });

  // ---- header avatar ----
  const avatarEl = root.querySelector("#profile-button");
  async function refreshAvatar() {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const p = (await db.ref(`profiles/${uid}`).get()).val() || {};
    fillAvatar(avatarEl, p.pfp, 18);
    avatarEl.style.setProperty("--ring", p.nameColor || DEFAULT_NAME_COLOR);
  }
  fillAvatar(avatarEl, "", 18);
  refreshAvatar().catch(console.error);

  // ---- routing ----
  let currentTab = null;
  let gameOpenedInApp = false;

  function parse() {
    const [tab, sub] = location.hash.replace(/^#\/?/, "").split("/");
    return { tab: pages.has(tab) ? tab : "games", sub: sub ? decodeURIComponent(sub) : null };
  }

  function navigate(tab, sub) {
    const hash = `#/${tab}${sub ? "/" + encodeURIComponent(sub) : ""}`;
    if (location.hash === hash) return route();
    const game = sub && gameById(sub);
    if (game && CATEGORY_IDS.includes(tab)) gameOpenedInApp = true;
    location.hash = hash;
  }

  function closeGame() {
    const { tab } = parse();
    if (gameOpenedInApp) {
      gameOpenedInApp = false;
      history.back();
    } else {
      history.replaceState(null, "", `#/${tab}`);
      route();
    }
  }

  function showTab(id) {
    if (currentTab === id) return;
    currentTab = id;
    for (const [pid, page] of pages) page.el.hidden = pid !== id;
    root.querySelectorAll(".tab-link").forEach((a) => {
      const on = a.dataset.tab === id;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    avatarEl.classList.toggle("active", id === "profile");
    pages.get(id).onShow?.();
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
  }

  function route() {
    const { tab, sub } = parse();
    showTab(tab);
    const game = sub && CATEGORY_IDS.includes(tab) ? gameById(sub) : null;
    if (game) openGameModal(game, closeGame);
    else closeGameModal();
    if (tab === "tools") tools.select(sub || tools.current() || "wheel");
  }

  window.addEventListener("hashchange", route);

  // Any card or "Details" button opens its game; any play link records the play.
  root.addEventListener("click", (e) => {
    const play = e.target.closest("[data-play]");
    if (play) {
      markPlayed(play.dataset.play);
      return;
    }
    const card = e.target.closest("[data-game]");
    if (card) {
      const game = gameById(card.dataset.game);
      if (game) navigate(game.category, game.id);
    }
  });

  // ---- search ----
  const search = initSearch(navigate);
  root.querySelector("#search-trigger").addEventListener("click", search.open);

  root.querySelector("#logout-button").addEventListener("click", async () => {
    await goOffline();
    auth.signOut();
  });

  startRatings();
  route();

  return {
    el: root,
    stop() {
      window.removeEventListener("hashchange", route);
      stops.forEach((s) => s && s());
      stopRatings();
      closeGameModal();
      search.destroy();
    },
  };
}
