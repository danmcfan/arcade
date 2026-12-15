<h1 align="center">
  <a href="https://arcade.dannyobrien.dev/"><img src="docs/media/arcade.gif" width="384" alt="Arcade"></a>
</h1>

<p align="center">
  Five tokens. Three scores to beat.
</p>

<p align="center">
  <strong><a href="https://arcade.dannyobrien.dev/">Play in browser</a></strong>
  ·
  <a href="https://arcade.dannyobrien.dev/trailer.mp4">Watch trailer&nbsp;(0:38)</a>
</p>

<p align="center">
  <img src="docs/media/brass-monkey.gif" width="32%" alt="Brass Monkey jumps rolling gears and climbs the ladders to the exit.">
  <img src="docs/media/sweet-sam.gif" width="32%" alt="Sweet Sam grabs a honey pot and chases the bees through the maze.">
  <img src="docs/media/firefly.gif" width="32%" alt="Firefly dodges diving insects and fires sparks into the swarm.">
</p>

Arcade requires a keyboard. Walk up to a cabinet with the **arrow keys** or **WASD** and press **Space** to play. Beat all three house scores to win.

| Cabinet          | Stamp challenge                              | House score |
| ---------------- | -------------------------------------------- | ----------: |
| **Brass Monkey** | Jump over gears and clear the first floor.   |      25,000 |
| **Sweet Sam**    | Eat a honey pot, then catch a bee.           |      30,000 |
| **Firefly**      | Hit all eight enemies in one challenge wave. |      40,000 |

Finish a run after completing its challenge to earn a stamp and light up the cabinet. All three stamps unlock gold crowns.

## The prize counter

A good run in **Firefly** can save you in **Sweet Sam**. Score 15,350 in Firefly to earn **61 tickets**, then spend **50** on a Smoke Bomb. The next time the bees corner you, press **Space** to disappear for five seconds.

<p align="center">
  <img src="docs/media/hub.gif" width="480" alt="Walking from Firefly to the prize counter, buying a Smoke Bomb and returning to Sweet Sam with 11 tickets left.">
</p>

Each cabinet has three permanent upgrades. Press **P** at the counter to pin one and track your progress on the payout screen.

<details>
<summary><strong>Controls and cabinet tricks</strong></summary>

| Keys                | Action                                              |
| ------------------- | --------------------------------------------------- |
| Arrow keys or WASD  | Move or choose a menu item                          |
| Space, E or Enter   | Play, interact, skip a title, jump, fire or confirm |
| P                   | Pin or unpin a prize at the counter                 |
| Esc, Q or Backspace | Pause or go back                                    |

- **Brass Monkey** — Hold Down beside a wrench to smash hazards for ten seconds. You can’t jump or climb while swinging it. Press Space to skip the intro on repeat visits.
- **Sweet Sam** — Grab a honey pot and chase the sleepy bees. Each catch in a row is worth twice as much as the last. The Smoke Bomb gives you one escape per life.
- **Firefly** — Hold Space to fire. With the Firecracker, tap Up twice on a regular stage to clear the sky. You start with one charge and can refill it with 16 hits in a Challenging Stage.

</details>

<details>
<summary><strong>Tickets, free play and saves</strong></summary>

Each paid run costs one token. Press Space again to skip the cabinet title, or wait 2.4 seconds for the game to start.

Finish the run to earn one ticket per 250 points, rounded down, with a minimum of one. Quitting early forfeits the payout. Press Space to skip the count, then choose the arcade floor or a replay. Replays skip the title and cost one token while you have tokens left.

When you run out of tokens, **free play** still earns stamps and high scores, but pays no tickets. The change machine on the right sells tokens for five tickets each. If you’re out of tokens and short on tickets, it accepts whatever you have left, even zero.

**Continue** restores your position, wallet, prizes, stamps, pinned goal and high scores in the same browser. Closing the tab ends the current run.

</details>

## Run locally

Install [Bun](https://bun.sh/) 1.4.2, then run these commands from the repository root.

```sh
bun install --frozen-lockfile
bun run dev
```

Open `http://localhost:3000`. Add `?scene=game` to start on the arcade floor or `?debug` to expose `window.__arcade`. Press **Shift+P** to toggle hitboxes and the debug panel.

<details>
<summary><strong>Tests, builds and asset tools</strong></summary>

```sh
bun test         # Run the game logic tests without a browser
bun run check    # Check types, lint, formatting and unused code, then test and build
bun run build    # Bundle the game and trailer into dist/
bun run preview  # Serve the production build
bun run format   # Format the source
bun run art      # Regenerate pixel art
bun run sounds   # Regenerate music and sound effects
bun run pixel    # Inspect sprites and compare changes
```

Every push to `main` runs the full check before deploying to GitHub Pages.

</details>

## Inside the cabinets

Arcade started as a [Go game compiled to WebAssembly](docs/adr/0001-typescript-and-bun-on-canvas.md). It now runs on **TypeScript and Canvas 2D** with no runtime dependencies.

- **Game loop.** The [engine](src/engine/loop.ts) advances 60 ticks per second. Visual effects use a [separate random sequence](src/engine/rng.ts) so a new spark won’t change where a bee turns. The [test hook](src/engine/testhook.ts) replays scripted inputs for the gameplay GIFs above.
- **Shared progress.** Each [cabinet](src/game/minigames.ts) defines its controls, prizes and stamp goal. The [wallet](src/arcade/wallet.ts) tracks the rewards. [Sweet Sam](src/sweet-sam/advantages.ts) turns a Smoke Bomb into 300 ticks of invisibility.
- **Art and music.** The [sprites](src/sweet-sam/art.ts) use GrafxKid’s [Sweetie 16](https://lospec.com/palette-list/sweetie-16) palette. The [logo](src/ui/titleArt.ts), [game titles](src/ui/marqueeArt.ts) and [portraits](src/ui/portraitArt.ts) started as generated artwork. Bun scripts turn the pixel grids and [chiptune notes](src/ui/sounds.ts) into PNGs and WAVs. Tests check that the files match their source.

[Brass Monkey](src/brass-monkey/) · [Sweet Sam](src/sweet-sam/) · [Firefly](src/firefly/) · [Design decisions](docs/adr/) · [Port notes](docs/port-notes.md)

[![Check and deploy](https://github.com/danmcfan/arcade/actions/workflows/deploy.yml/badge.svg)](https://github.com/danmcfan/arcade/actions/workflows/deploy.yml) · [MIT License](LICENSE) · Danny O’Brien
