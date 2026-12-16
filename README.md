# Mat Tavern
[![Google](https://img.shields.io/badge/hosted%20on-Google%20Sites-4285F4?logo=google&logoColor=white)](https://sites.google.com)
![Status](https://img.shields.io/badge/status-stable-purple)
![Supporters](https://img.shields.io/badge/supporters-4-orange)
[![Last commit](https://img.shields.io/github/last-commit/love-buggedd/mattavern)](https://github.com/love-buggedd/mattavern/commits/main)

This is the Mat Tavern repository and contains all of its assets for open-source usage and inspection.

## Overview
All files are hosted on `sites.google.com/*****.***/mattavern`

Mat Tavern is a web-porting hub that's used by my personal friends and myself. It exists to be used for its various tools, chatboxes, and especially its web-ported game catalogue.

### Features
- Games Page
    > Contains externally ported games, will continue to grow if I find more ports that I haven't made.
- Wheel
    > A customizable wheel that you can spin for random selection, by default has all available games.
- Chatroom
    > Text channels (#general, #games, #off-topic) and DMs with replies, reactions, edits, typing indicators, unread markers and an online member list.

### Future Features
All of these ports will be done exclusively by me.

- Gas
    > A library of exclusively steam games.
- Groove
    > Another library for all games that aren't on steam.

## Emulation Tools
- PEMSA

*Work in Progress*
- Unity
- Godot

## Development
The site lives in `web/` and is built with Vite. `node_modules/` and `web/dist/` are not committed; Netlify runs `npm ci` and `npm run build` on every deploy (see `netlify.toml`).

```sh
cd web
npm ci
npm run dev      # local dev server
npm run build    # production build into web/dist
```

### Hosting
- **Main site:** [mat-tavern.web.app](https://mat-tavern.web.app) on Firebase Hosting. Every push to `main` builds `web/` and deploys it with the `Firebase Hosting` GitHub Action, together with `assets/`. Pull requests get a temporary preview link. The action needs the `FIREBASE_SERVICE_ACCOUNT` repository secret.
- **Game pages:** [mattavern.netlify.app](https://mattavern.netlify.app) on Netlify, which still builds the whole site from `netlify.toml`. Play links always open there, and `/ports/...` on the Firebase site redirects there.

Firebase Realtime Database security rules are kept in `database.rules.json`. Paste them into the Firebase console (Realtime Database > Rules) to apply them.

## Credit
Thank you [`gn-math`](https://github.com/genizy/web-port/tree/main) contributors for all the external web-ports.
Credit to Anthropic's Claude for assisting in the backend's development when I got stumped.

All other credit goes to Matt R. `love-buggedd`.
