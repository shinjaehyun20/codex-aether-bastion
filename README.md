# Aether Bastion 3D · v2.0.0

Choose a battlefield, build a line of towers, and defend its core for twelve waves. Each battlefield has its own campaign. Endless operations send alternating bosses every five waves and track the best score and wave for each battlefield and difficulty.

![Battlefield selection in Aether Bastion](docs/screenshots/v2-title.webp)

## Play locally

Use a WebGL 2 browser and Node.js 20.19+ on the 20.x line, or 22.12+. From the repository root run

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --port 8787
```

Open `http://127.0.0.1:8787/`. On Windows, double-click `start.bat` to build and launch, then `stop.bat` to stop the server. Reuse the same browser, address and port for your saves. The production build can install and cache the game after the first online visit. [Korean player guide](README_KO.md) · [Pages setup and offline verification](docs/DEPLOYMENT.md)

| Battlefield | Build sites | How to defend it |
| --- | ---: | --- |
| Bastion | 15 | The original three approaches converge at the citadel. Cover two approaches with each inner tower. |
| Canyon Crossfire | 13 | Rock outcrops block targeting. Cover the rift at the central junction from both sides before enemies accelerate through it. |
| Multiring Core | 12 | Three concentric rings are connected by transfer bridges. Five outer, four middle and three inner sockets force a choice between early damage and a final defense. |

| Canyon Crossfire | Multiring Core |
| --- | --- |
| ![Gameplay above the branching canyon](docs/screenshots/v2-canyon.webp) | ![Gameplay on the three-ring citadel](docs/screenshots/v2-multiring.webp) |

## In the field

- Click or tap a tower card and an empty site. Keys **1–7** select Vulcan, Frost, Sunburst, Arc, Rail, Prism and Warden. Select a built tower to inspect its range or specialize it. Prism's beam pierces a line of enemies. Warden strengthens one nearby tower and slows enemies with a pulse.
- Pair Frost with Rail for bonus damage to slowed targets, Arc with Frost for chaining slows, or Sunburst with Prism for more damage from both towers. The inspector identifies active links.
- Inspect the next wave before deploying. **Space** starts it. **Q** aims Orbital Strike, **E** casts Stasis, **X** cycles 1×/2×/3×, and **Esc** cancels the current command or pauses. Drag to orbit, then scroll or pinch to zoom. **M** and **B** toggle sound and music.
- **C** opens the field codex and freezes the operation. Build a tower, defeat an enemy, or clear a campaign to record its entry. Settings also provide the codex, speed, quality, restart and save controls.
- Aegis carriers stagger when their barrier breaks. Menders slow down while healing. Phasers jump ahead along the route. The wave-six boss tests the defense before the wave-twelve Rift Lord adds reinforcements, a cycling shield and route changes to its pulse and exposed weak point.

| Beam fusion | Prism codex entry | Intermission at 3× |
| --- | --- | --- |
| ![Prism next to Sunburst with the synergy active](docs/screenshots/v2-synergy.webp) | ![Prism specifications after construction](docs/screenshots/v2-codex.webp) | ![Next-wave composition before deployment](docs/screenshots/v2-wave-preview.webp) |

## Artwork and verification

The SVG masters in `art-src/` generate the unit portraits, HUD symbols, app icons and share card with `npm run build:art`. Battlefield thumbnails use the game's WebGL scene. The quality selector supports Auto, High and Low. The settings panel records transitions. WebGL context recovery and tab suspension preserve the operation.

| Unit and interface artwork | Small-size icon inspection |
| --- | --- |
| ![Unit portraits and interface marks](docs/screenshots/icon-sheet.webp) | ![App marks at 16, 24, 48 and 192 pixels](docs/screenshots/icon-legibility.webp) |

The release build transformed 53 modules in 4.70 seconds with zero type errors. All 134 unit tests and all 20 Chromium end-to-end tests passed. The browser run took 10.3 minutes and included offline play at both deployment paths. Run `npm run typecheck`, `npm test`, `npm run build` and `npm run test:e2e` to check the release. Install Playwright Chromium first with `npx playwright install chromium`, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a compatible installed browser. Physical GPUs, mobile devices, the native v2 Windows launcher and the hosted GitHub Pages URL remain unverified. [Verification report](VERIFICATION.md)
