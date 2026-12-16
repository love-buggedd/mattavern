// Entry point: shows the login screen or the app depending on auth state.
import "../css/base.css";
import "../css/login.css";
import "../css/shell.css";
import "../css/catalogue.css";
import "../css/modal.css";
import "../css/search.css";
import "../css/tools.css";
import "../css/chat.css";
import "../css/profile.css";

import { auth, db, session } from "./firebase.js";
import { buildLogin } from "./login.js";
import { buildShell } from "./shell.js";
import { startDMListener, resetChat } from "./chat.js";

let loginInst = null;
let shellInst = null;

auth.onAuthStateChanged(async (user) => {
  if (user) {
    if (!session.username) {
      const snap = await db.ref(`uid_to_username/${user.uid}`).get();
      session.username = snap.val();
    }
    const adminSnap = await db.ref(`admins/${user.uid}`).get();
    session.isAdmin = adminSnap.val() === true;

    startDMListener(user);

    if (loginInst) {
      loginInst.stop();
      loginInst.el.remove();
      loginInst = null;
    }
    if (!shellInst) shellInst = buildShell();
  } else {
    session.username = null;
    session.isAdmin = false;
    resetChat();
    if (shellInst) {
      shellInst.stop();
      shellInst.el.remove();
      shellInst = null;
    }
    if (!loginInst) loginInst = buildLogin();
  }
});
