// Firebase setup. The compat SDK is loaded from the CDN in index.html.
/* global firebase */
firebase.initializeApp({
  apiKey: "AIzaSyD4yKI62hSUA0vr3Peq6oDsBGFyqmd93Fo",
  authDomain: "mat-tavern.firebaseapp.com",
  databaseURL: "https://mat-tavern-default-rtdb.firebaseio.com",
  projectId: "mat-tavern",
  storageBucket: "mat-tavern.firebasestorage.app",
  messagingSenderId: "585863762633",
  appId: "1:585863762633:web:ab65945e91015f0010f318",
});

export const auth = firebase.auth();
export const db = firebase.database();
export const TIMESTAMP = firebase.database.ServerValue.TIMESTAMP;
export const DEFAULT_NAME_COLOR = "#d24cff";

// Shared session state, set on sign-in and cleared on sign-out.
export const session = {
  username: null,
  isAdmin: false,
};

// The signed-in user's public profile fields, for stamping on messages and comments.
export async function myProfileStamp() {
  const uid = auth.currentUser.uid;
  const p = (await db.ref(`profiles/${uid}`).get()).val() || {};
  return {
    uid,
    displayUsername: p.displayUsername || session.username || "Anonymous",
    nameColor: p.nameColor || DEFAULT_NAME_COLOR,
    pfp: p.pfp || "",
  };
}
