# Arcade

**[▶ Play it in your browser](https://arcade.dannyobrien.dev/)** · [![Check and deploy](https://github.com/danmcfan/arcade/actions/workflows/deploy.yml/badge.svg)](https://github.com/danmcfan/arcade/actions/workflows/deploy.yml)

Pixel art games within a game. Walk around an arcade, step up to a cabinet, and play the minigame inside.

<p align="center"><img src="docs/media/hub.gif" alt="Touring the arcade hub: each cabinet, the change machine, back to the prize counter" width="480"></p>

| Sweet Sam                                                                                                                                 | Firefly                                                                                                           | Brass Monkey                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/media/sweet-sam.gif" alt="Sweet Sam: the bear eats honey drops, then a honey pot, and chases the scared bees" width="240"> | <img src="docs/media/firefly.gif" alt="Firefly: the firefly clears stage 1, dodging dives and shots" width="240"> | <img src="docs/media/brass-monkey.gif" alt="Brass Monkey: the monkey climbs the girder floor, jumping gears, to the exit door" width="240"> |
| A Pac-Man-like maze: a bear eats its way past bees, true to the arcade original.                                                          | A Galaga-like shooter: a firefly takes on swooping moths, wasps and owls.                                         | A Donkey Kong-like climb: a brass robot monkey escapes a gnome's factory.                                                                   |

Win tickets on paid plays and spend them at the prize counter. Press **P** on a prize to track it at payout. Space finishes the count, then the arrows choose between returning to the room and replaying. A replay costs one token. When you run out, free play still earns stamps and high scores.

Light up each cabinet by earning its stamp. Collect all three for a set of gold crowns. Beat all three house high scores for the arcade win. The browser saves your room, stamps, prize goal and best scores.

- **Sweet Sam** earns a stamp for catching a bee. With the Smoke Bomb, press Space to hide once per life.
- **Firefly** earns a stamp for hitting all eight enemies in a single challenge wave. Hold Space to fire. With the Firecracker, tap Up twice on a regular stage to clear the sky. Start each run with one charge and earn another with 16 hits in a Challenging Stage.
- **Brass Monkey** earns a stamp for clearing the girder floor. Press Space to jump or skip a repeat intro. Hold Down by a wrench to trade jumping and climbing for ten seconds of smashing hazards.

## Controls

| Key               | Action                                            |
| ----------------- | ------------------------------------------------- |
| WASD / arrow keys | Move; choose in menus                             |
| Space             | Interact, use an ability or confirm in menus      |
| P                 | Pin or unpin a prize at the counter               |
| Esc               | Leave a minigame; in the hub, open the pause menu |

It needs a keyboard; phones and tablets get a notice instead.

## How it's made

- **TypeScript on a plain `<canvas>`.** No game engine, no framework and no runtime dependencies: just a fixed 60-ticks-per-second loop over Canvas 2D.
- **Art and music written as code.** Every sprite, the hub room, the pixel font and the title logo are rows of palette letters or ASCII in the source, in the [Sweetie 16](https://lospec.com/palette-list/sweetie-16) palette by GrafxKid. The title music and menu sounds are chiptune written as notes. Generator scripts turn them into PNGs and WAVs, and a test fails if the committed files drift from their source.
- **Deterministic and testable.** Seeded RNG and fixed ticks mean a game plays out the same way every time. With `?debug` in the URL, a test hook can step frames, script input and read state, which drives the browser checks and the GIFs on this page: each is a played run stepped one tick at a time, every frame captured.
- **[Bun](https://bun.sh/)** builds, serves and tests it. Every push to `main` runs the full check (strict `tsc`, Oxlint, Prettier, knip, tests, build) and then deploys to GitHub Pages.
- **A port.** It started as a Go game and was ported to TypeScript. `docs/port-notes.md` records the differences.

## Run it locally

Requires [Bun](https://bun.sh/) 1.4.2.

```sh
bun install
bun run dev      # http://localhost:3000 with hot reload
bun test
```

<details>
<summary>All scripts</summary>

```sh
bun run build    # production bundle in dist/
bun run preview  # serve dist/
bun run check    # typecheck, lint, format check, knip, tests and build, as CI does
bun run format   # rewrite files in Prettier style
bun run art      # regenerate the pixel art PNGs from their source
bun run sounds   # regenerate the title music and menu sounds
bun run pixel    # inspect art: rows, colours, before/after sheets
```

`?scene=game` skips the title screen. `?debug` installs the `window.__arcade` test hook (contract: `src/engine/testhook.ts`), and Shift+P toggles hitboxes and a debug panel.

</details>

## Project layout

- `src/engine/`: canvas drawing, input, audio, assets, RNG, scaling, test hook
- `src/game/`: the top-level loop (hub plus active minigame) and scenes
- `src/title/`: title screen, intro, pause menu and save
- `src/ui/`: pixel font, logo, hub and player art, sounds
- `src/arcade/`: the hub
- `src/sweet-sam/`, `src/firefly/`, `src/brass-monkey/`: the minigames
- `scripts/`: art and sound generators and the browser capture harness
- `docs/`: design records (`docs/adr/`), port notes, and the workflow docs for coding agents (`docs/agents/`)

## License

[MIT](LICENSE)
