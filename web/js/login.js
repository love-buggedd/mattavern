// Login screen.
import { auth, db, session } from "./firebase.js";
import { initParticles } from "./particles.js";

export function buildLogin() {
  const overlay = document.createElement("div");
  overlay.id = "login-overlay";
  overlay.innerHTML = `
        <div id="login-group">
            <div id="login-card">
                <button id="info-button" title="Info">
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>
                </button>
                <h2 id="login-title">Mät Tavern</h2>
                <p id="login-subtitle">BORED LOGIN PAGE</p>
                <input id="login-username" type="text" placeholder="Username" autocomplete="username">
                <input id="login-password" type="password" placeholder="Password" autocomplete="current-password">
                <button id="login-btn">Enter</button>
                <p id="login-error"></p>
            </div>
            <div id="info-panel">
                <button id="info-close" title="Close">
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                </button>
                <div id="info-panel-inner">
                    <div id="info-content">
                        <h1>About This Site</h1>
                        <p>The <b>Mät Tavern</b> is a secure site created by <code>Matt E.</code>.</p>
                        <h1>A Login Page</h1>
                        <p>Well, this is a <b>private website</b> that is only accessible to <code>authorized users</code>.</p>
                        <p>Use the login provided to you to gain access.</p>
                    </div>
                </div>
            </div>
        </div>
    `;
  document.body.appendChild(overlay);

  const stop = initParticles(overlay);

  const loginBtn = overlay.querySelector("#login-btn");
  const usernameInput = overlay.querySelector("#login-username");
  const passwordInput = overlay.querySelector("#login-password");
  const errorEl = overlay.querySelector("#login-error");

  const loginErr = [
    "I'm sorry, who are you again?",
    "That doesn't seem to be quite right.",
    "Maybe you should check that again.",
    "Are you sure that's correct?",
    "Hmm, that doesn't look right.",
    "I don't think that's the right one.",
    "That seems to be incorrect.",
    "Oops! That doesn't seem to work.",
    "Are you sure you entered that correctly?",
    "Hmm, that doesn't match our records.",
  ];

  async function login() {
    const username = usernameInput.value.trim();
    const password = passwordInput.value;
    if (!username || !password) return;

    loginBtn.disabled = true;
    errorEl.textContent = "";

    try {
      const snap = await db.ref("users/" + username + "/email").get();
      if (!snap.exists()) {
        errorEl.textContent = loginErr[Math.floor(Math.random() * loginErr.length)];
        loginBtn.disabled = false;
        return;
      }
      session.username = username;
      const cred = await auth.signInWithEmailAndPassword(snap.val(), password);
      const uid = cred.user.uid;
      // first-login plumbing — non-blocking
      db.ref(`users/${username}/uid`).transaction((cur) => (cur === null ? uid : undefined));
      db.ref(`uid_to_username/${uid}`).set(username);
      db.ref(`profiles/${uid}`)
        .get()
        .then((ps) => {
          if (!ps.exists())
            db.ref(`profiles/${uid}`).set({
              displayUsername: username,
              usernameHistory: [username],
            });
        });
    } catch (err) {
      session.username = null;
      errorEl.textContent = loginErr[Math.floor(Math.random() * loginErr.length)];
      console.error(err);
      loginBtn.disabled = false;
    }
  }

  const group = overlay.querySelector("#login-group");
  const infoBtn = overlay.querySelector("#info-button");
  const infoClose = overlay.querySelector("#info-close");

  infoBtn.addEventListener("click", () => group.classList.add("info-open"));
  infoClose.addEventListener("click", () => group.classList.remove("info-open"));

  loginBtn.addEventListener("click", login);
  usernameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") passwordInput.focus();
  });
  passwordInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") login();
  });

  usernameInput.focus();

  return { el: overlay, stop };
}
