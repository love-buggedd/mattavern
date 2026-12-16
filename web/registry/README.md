# Game registry

`games.json` is the one list of every game on the site. The site reads it at
build time, so adding a game never means touching JavaScript.

## Add a game

1. Put the game's page in `ports/external-ports/` (any file name works).
2. Add an entry to `games` in `games.json`:

```json
{
  "id": "my-game",
  "name": "My Game",
  "category": "games",
  "file": "mygamepage.html",
  "description": "What Matt thinks of it."
}
```

3. Push. Netlify rebuilds, and `npm run build` checks the registry first.

## Fields

| Field | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Stable key. Ratings and comments are stored under it, so never rename it. Lowercase letters, digits and dashes. |
| `name` | yes | Shown on cards and in search. |
| `category` | yes | `games` (arcade / misc), `gas` (Steam, itch.io, Epic style games) or `groove` (emulation). |
| `file` | one of these | File name inside `defaultDir` (`ports/external-ports/`). |
| `path` | one of these | Path from the site root, for pages outside `defaultDir`, such as `emulators/pico8/index.html`. |
| `url` | one of these | A full link to somewhere else entirely. |
| `description` | yes | The blurb in the game window. |
| `summary` | no | Short line for the featured banner. Falls back to `description`. |
| `aliases` | no | Other names search should match, such as the full title. |
| `tags` | no | Extra search words, such as `multiplayer` or `horror`. |
| `icon` | no | Image path from the site root (or full URL) for the card. Without one, the card draws a monogram. |
| `banner` | no | Wide image for the featured banner. |
| `featured` | no | `true` to put the game in its tab's banner. The first featured game per tab wins. |
| `system` | no | For `groove` entries: the console or emulator, such as `PICO-8`. |
| `hidden` | no | `true` to keep the entry but hide it from the site. |

Links are built as `site` + (`path`, or `defaultDir` + `file`), so a game in
`ports/external-ports/abc.html` opens at `https://mattavern.netlify.app/ports/external-ports/abc.html`.

`npm run check:registry` lists broken entries and any page in `ports/external-ports/`
that no entry points to.

## Icons

Card icons live in `assets/page/games/icons/<id>.webp` (256×256). Most come from the
[gn-math covers](https://github.com/gn-math/covers) that match the ports, and the
DELTARUNE logo from the port's own repo, and the Gun Mayhem, Dragon Fist and
Rooftop Run art from twoplayergames.org. Games without an `icon` show a monogram.
