# Aether Bastion 3D

A 3D tower defense game that runs in the browser. Pick one of three battlefields, build towers on its fixed sites, and hold the Aether Core through a twelve-wave campaign or an endless operation.

**[Play in the browser](https://shinjaehyun20.github.io/codex-aether-bastion/)** · [한국어 안내](README_KO.md) · [Verification record](VERIFICATION.md)

![Aether Bastion 3D key art](public/og-aether.png)

## Features

- **Three battlefields, three campaigns.** Bastion converges three approaches on the citadel, Canyon Crossfire hides its lanes behind rock outcrops, and Multiring Core spreads twelve sites over three concentric rings.
- **Twelve waves and an endless mode.** Every battlefield has a campaign with a mid boss at wave six and the Rift Lord at wave twelve. Endless sends alternating bosses every five waves and keeps raising enemy health, armor, speed and rewards past wave thirty.
- **Seven towers and three synergies.** Vulcan, Frost, Sunburst, Arc, Rail, Prism and Warden each specialize into one of two branches at level two. Frost + Rail adds damage to slowed targets, Arc + Frost strengthens slows, and Sunburst + Prism boosts both towers.
- **Skills, speed and a field codex.** Orbital Strike, Stasis, 1×/2×/3× game speed, and a codex that fills in as you build towers, defeat enemies and clear campaigns.
- **Made for the browser.** WebGL 2 rendering on three.js, adaptive quality, keyboard and touch controls, Korean and English interface, automatic saves, and an installable PWA that plays offline.

## Battlefields

| Battlefield | Build sites | How to defend it |
| --- | ---: | --- |
| Bastion | 15 | Three routes meet at the core. An inner tower can cover two approaches at once. |
| Canyon Crossfire | 13 | Rock outcrops block sight lines and enemies speed up through the central junction. Split the approaches from both sides of the crossroads. |
| Multiring Core | 12 | Five outer, four middle and three inner sites are linked by transfer bridges. Choose between early damage on the way in and a final defense of the core. |

| Canyon Crossfire | Multiring Core |
| --- | --- |
| ![Gameplay above the branching canyon](docs/screenshots/v2-canyon.webp) | ![Gameplay on the three-ring citadel](docs/screenshots/v2-multiring.webp) |

![Battlefield and difficulty selection](docs/screenshots/v2-title.webp)

## How to play

Choose a battlefield, a difficulty (Easy, Normal or Hell) and a mode, then enter the field. Click or tap a tower card and an empty site to build; before the first wave you can place as many towers as your gold allows. Inspect the incoming wave in the panel below the field and press **Space** when the line is ready. Each tower starts at level one and specializes at level two, up to level three.

Between waves you recover bonus gold and up to eight points of core integrity. Score counts enemy kills, completed waves, boss kills, destroyed weak points and the core bonus for a campaign win, and the best score and wave are kept per battlefield, mode and difficulty.

## Controls

| Input | Action |
| --- | --- |
| Drag the field | Orbit the camera around the core |
| Mouse wheel or pinch | Zoom out and in |
| `1`–`7`, or a tower card | Select Vulcan, Frost, Sunburst, Arc, Rail, Prism or Warden |
| Click/tap an empty site | Build the selected tower |
| Click/tap a built tower | Inspect range and damage, choose a specialization, upgrade |
| `Space` | Start the next wave (or call it early during the intermission) |
| `Q`, then click the field | Aim Orbital Strike at that position |
| `E` | Cast Stasis to slow every enemy on the field |
| `X` | Cycle 1× → 2× → 3× speed |
| `Esc` | Cancel the current order or pause and resume |
| `C` | Open the field codex (pauses the operation) |
| `M` / `B` | Toggle sound effects and music |
| Quality button | Switch Auto, High or Low; the HUD shows FPS |

| Beam fusion | Prism codex entry | Intermission at 3× |
| --- | --- | --- |
| ![Prism next to Sunburst with the synergy active](docs/screenshots/v2-synergy.webp) | ![Prism specifications after construction](docs/screenshots/v2-codex.webp) | ![Next-wave composition before deployment](docs/screenshots/v2-wave-preview.webp) |

## Tech stack

| Layer | Tools |
| --- | --- |
| Rendering | three.js 0.180 (WebGL 2), custom terrain, effects and post-processing |
| Language | TypeScript 5.9, strict type checking |
| Build and dev server | Vite 7 |
| Unit tests | Vitest |
| End-to-end tests | Playwright (Chromium) |
| Runtime | Node.js 20.19+ on the 20.x line, or 22.12+ |

## Run locally

Use a browser with WebGL 2 enabled. From the repository root:

```sh
npm ci
npm run dev
```

Open the dev server address that Vite prints (by default `http://localhost:5173/`).

To run the production build the way it is served on GitHub Pages:

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --port 8787
```

Open `http://127.0.0.1:8787/`. Saves are stored per browser, address and port, so keep the same one to continue an operation. On Windows, `start.bat` builds and opens the game, and `stop.bat` shuts the server down.

## Tests

```sh
npm run typecheck   # tsc --noEmit
npm test            # Vitest unit suite
npx playwright install chromium
npm run test:e2e    # Playwright suite (builds into dist-e2e)
```

`npm run build` runs the type check before the Vite build. The [`Deploy Aether Bastion to Pages`](.github/workflows/deploy-pages.yml) workflow runs `npm ci` and `npm test` on Node 20 and 22 for every push to `main`.

## Artwork

The SVG masters in `art-src/` generate unit portraits, HUD symbols, app icons and the share card:

```sh
npm run build:art
```

Battlefield thumbnails are captured from the game's own WebGL scene.

## Deployment

Pushing to `main` builds with the `/codex-aether-bastion/` base path and publishes `dist/` to GitHub Pages. The Pages source, local sub-path build and offline install checks are described in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## License

[MIT](LICENSE) © 2026 Jaehyun Shin

Third-party assets and their licenses:

- [three.js](https://threejs.org/) — MIT
- Barlow Condensed typeface in `public/fonts/` — SIL Open Font License 1.1, see [OFL-Barlow.txt](public/fonts/OFL-Barlow.txt)
