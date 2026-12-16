// Profile tab: edit picture, username, name colour and bio.
import { auth, db, session } from "./firebase.js";

export const PROFILE_TAB_HTML = `
        <div id="profile-tab">
            <div id="profile-card">
                <div id="profile-preview">
                    <div id="profile-pfp-wrap">
                        <svg id="profile-pfp-placeholder" xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                        <img id="profile-pfp-img" src="" alt="" style="display:none;width:100%;height:100%;object-fit:cover;">
                    </div>
                    <div id="profile-preview-info">
                        <p id="profile-preview-name">username</p>
                        <p id="profile-preview-email">—</p>
                    </div>
                </div>

                <div id="profile-form">
                    <div class="profile-field">
                        <label class="profile-label">Profile Picture URL</label>
                        <input id="profile-pfp-input" type="url" placeholder="https://...">
                    </div>

                    <div class="profile-field">
                        <label class="profile-label">Username</label>
                        <input id="profile-username-input" type="text" placeholder="username">
                        <p id="profile-username-history"></p>
                    </div>

                    <div class="profile-field">
                        <label class="profile-label">Name Color</label>
                        <div id="profile-color-row">
                            <button class="color-swatch" data-color="#d24cff" style="background:#d24cff"></button>
                            <button class="color-swatch" data-color="#ff6b6b" style="background:#ff6b6b"></button>
                            <button class="color-swatch" data-color="#4ecdc4" style="background:#4ecdc4"></button>
                            <button class="color-swatch" data-color="#45b7d1" style="background:#45b7d1"></button>
                            <button class="color-swatch" data-color="#f9ca24" style="background:#f9ca24"></button>
                            <button class="color-swatch" data-color="#a8e6cf" style="background:#a8e6cf"></button>
                            <button class="color-swatch" data-color="#ffffff" style="background:#fff;border-color:rgba(255,255,255,0.25)"></button>
                            <div id="profile-color-custom-wrap">
                                <input id="profile-color-custom" type="color" value="#d24cff" title="Custom color">
                                <input id="profile-color-hex" type="text" placeholder="#d24cff" maxlength="7" spellcheck="false">
                            </div>
                        </div>
                    </div>

                    <div class="profile-field">
                        <label class="profile-label">Bio</label>
                        <textarea id="profile-bio-input" placeholder="Tell people about yourself..." maxlength="300"></textarea>
                        <p id="profile-bio-count">0 / 300</p>
                    </div>

                    <button id="profile-save-btn">Save Changes</button>
                    <p id="profile-msg"></p>
                </div>
            </div>
        </div>
`;

// First time the profile tab is shown. `onSaved` lets the header avatar refresh.
export async function initProfileTab(tab, onSaved) {
  const uid = auth.currentUser.uid;
  const email = auth.currentUser.email;

  const pfpPlaceholder = tab.querySelector("#profile-pfp-placeholder");
  const pfpImg = tab.querySelector("#profile-pfp-img");
  const previewName = tab.querySelector("#profile-preview-name");
  const previewEmail = tab.querySelector("#profile-preview-email");
  const pfpInput = tab.querySelector("#profile-pfp-input");
  const usernameInput = tab.querySelector("#profile-username-input");
  const historyEl = tab.querySelector("#profile-username-history");
  const colorCustom = tab.querySelector("#profile-color-custom");
  const hexInput = tab.querySelector("#profile-color-hex");
  const bioInput = tab.querySelector("#profile-bio-input");
  const bioCount = tab.querySelector("#profile-bio-count");
  const saveBtn = tab.querySelector("#profile-save-btn");
  const msgEl = tab.querySelector("#profile-msg");

  const snap = await db.ref(`profiles/${uid}`).get();
  const data = snap.val() || {};

  const initUsername = data.displayUsername || session.username || "";
  const initPfp = data.pfp || "";
  const initColor = data.nameColor || "#d24cff";
  const initBio = data.bio || "";
  let history = Array.isArray(data.usernameHistory) ? [...data.usernameHistory] : [initUsername];

  pfpInput.value = initPfp;
  usernameInput.value = initUsername;
  colorCustom.value = initColor;
  bioInput.value = initBio;
  bioCount.textContent = `${initBio.length} / 300`;
  previewEmail.textContent = email;

  function updatePfp(url) {
    if (url) {
      pfpImg.src = url;
      pfpImg.style.display = "";
      pfpPlaceholder.style.display = "none";
    } else {
      pfpImg.style.display = "none";
      pfpPlaceholder.style.display = "";
    }
  }

  pfpImg.onerror = () => {
    pfpImg.style.display = "none";
    pfpPlaceholder.style.display = "";
  };

  function setColor(color) {
    tab
      .querySelectorAll(".color-swatch")
      .forEach((s) => s.classList.toggle("selected", s.dataset.color === color));
    colorCustom.value = color;
    hexInput.value = color;
    previewName.style.color = color;
  }

  function renderHistory() {
    const current = usernameInput.value.trim();
    const older = [...new Set(history)].filter((u) => u !== current);
    historyEl.textContent = older.length ? `Past: ${older.join(", ")}` : "";
  }

  previewName.textContent = initUsername;
  previewName.style.color = initColor;
  updatePfp(initPfp);
  setColor(initColor);
  renderHistory();

  pfpInput.addEventListener("input", () => updatePfp(pfpInput.value.trim()));

  usernameInput.addEventListener("input", () => {
    previewName.textContent = usernameInput.value.trim() || initUsername;
    renderHistory();
  });

  tab.querySelectorAll(".color-swatch").forEach((sw) => {
    sw.addEventListener("click", () => setColor(sw.dataset.color));
  });

  colorCustom.addEventListener("input", () => {
    tab.querySelectorAll(".color-swatch").forEach((s) => s.classList.remove("selected"));
    hexInput.value = colorCustom.value;
    previewName.style.color = colorCustom.value;
  });

  hexInput.addEventListener("input", () => {
    const val = hexInput.value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(val)) {
      tab.querySelectorAll(".color-swatch").forEach((s) => s.classList.remove("selected"));
      colorCustom.value = val;
      previewName.style.color = val;
    }
  });

  bioInput.addEventListener("input", () => {
    bioCount.textContent = `${bioInput.value.length} / 300`;
  });

  saveBtn.addEventListener("click", async () => {
    const newUsername = usernameInput.value.trim();
    const newPfp = pfpInput.value.trim();
    const newColor = colorCustom.value;
    const newBio = bioInput.value.trim();

    if (!newUsername) {
      msgEl.textContent = "Username cannot be empty.";
      return;
    }

    saveBtn.disabled = true;
    msgEl.textContent = "";

    try {
      const newHistory = [...new Set([...history.filter((u) => u !== newUsername), newUsername])];
      await db.ref(`profiles/${uid}`).update({
        displayUsername: newUsername,
        pfp: newPfp,
        nameColor: newColor,
        bio: newBio,
        usernameHistory: newHistory,
      });
      history = newHistory;
      renderHistory();
      msgEl.textContent = "Saved!";
      if (onSaved) onSaved();
      setTimeout(() => {
        msgEl.textContent = "";
      }, 3000);
    } catch (err) {
      console.error(err);
      msgEl.textContent = "Failed to save.";
    } finally {
      saveBtn.disabled = false;
    }
  });
}
