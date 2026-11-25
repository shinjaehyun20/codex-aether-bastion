# Aether Bastion 3D

A browser-based WebGL 2 tower-defense game. Hold three invasion routes with five tower types, specialize your upgrades, and interrupt the Rift Lord's pulse with an orbital strike. Play the five-wave campaign or try to improve your saved Endless record.

## Play

Use a WebGL 2 browser and Node.js 20.19+ on 20.x, or Node.js 22.12+.

```sh
npm ci
npm run build
npm run preview
```

Open the address printed by Vite. On Windows, double-click `start.bat` to build if needed, start the loopback server, and open the default browser. Run `stop.bat` to stop that game's server. The default address is `http://127.0.0.1:8787/`. Keep that address stable to retain browser saves. Serve the contents of `dist/` over HTTPS to install the PWA and use its offline cache.

Drag to orbit and use the wheel or pinch to zoom. Select towers with **1–5**, choose a construction site, and press **Space** to start the wave. **Q** aims Orbital Strike, **E** slows enemies, and **Esc** pauses.

The quality setting exposes Auto, High, and Low. The Settings panel shows recent in-session quality decisions. Browser suspension and a lost WebGL context pause the simulation. The game rebuilds rendering resources when the context returns.

See the [Korean player guide](README_KO.md) and [verification report](VERIFICATION.md) for exact test output, the frame budget, and the Windows verification boundary.

## Screenshots

| Title and operation selection | Wave in progress |
| --- | --- |
| ![Title screen with campaign and difficulty selection](docs/screenshots/01-title.png) | ![Bastion under attack](docs/screenshots/02-combat.png) |

| Rift Lord combat | Tower specialization |
| --- | --- |
| ![Second-phase Rift Lord](docs/screenshots/03-boss.png) | ![Two tower upgrade branches](docs/screenshots/04-branches.png) |

| Victory and score | Mobile battlefield |
| --- | --- |
| ![Mission result with score breakdown](docs/screenshots/05-result.png) | ![Mobile play with touch build and zoom](docs/screenshots/06-mobile.png) |

| WebGL recovery | Adaptive quality log |
| --- | --- |
| ![An active operation suspended during actual WebGL context loss](docs/screenshots/07-context-recovery.png) | ![Observed quality changes in Settings](docs/screenshots/08-quality-history.png) |
