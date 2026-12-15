<h1 align="center">
  <a href="https://arcade.dannyobrien.dev/"><img src="src/assets/images/title-logo.png" alt="Arcade"></a>
</h1>

<p align="center">
  Walk into a pixel-art arcade with five tokens and three high scores to beat.<br>
  <strong><a href="https://arcade.dannyobrien.dev/">Play Arcade in your browser</a></strong> · Keyboard required
</p>

|                                                               Brass Monkey                                                               |                                                       Sweet Sam                                                        |                                                              Firefly                                                              |
| :--------------------------------------------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------------------------------------: |
| <img src="docs/media/brass-monkey.gif" width="240" alt="The robot monkey jumps rolling gears, climbs the ladders and reaches the exit."> | <img src="docs/media/sweet-sam.gif" width="240" alt="Sam eats a honey pot and catches three sleepy bees in the maze."> | <img src="docs/media/firefly.gif" width="240" alt="The firefly weaves under diving insects and fires sparks into the formation."> |
|                                          Jump over gears and climb out of the gnome’s factory.                                           |                               Eat the honey drops. Grab a honey pot and chase the bees.                                |                                      Dodge swooping owls and fire sparks at moths and wasps.                                      |
|                                                             Beat **25,000**                                                              |                                                    Beat **30,000**                                                     |                                                          Beat **40,000**                                                          |

## The prize counter

<img align="right" src="docs/media/hub.gif" width="320" alt="Walking from Firefly to the prize counter, buying a Smoke Bomb for 50 tickets and returning to Sweet Sam.">

A good run in **Firefly** can get you out of a tight spot in **Sweet Sam**.

The 61 tickets in this clip came from a 15,350-point Firefly run. At the counter, 50 buy a **Smoke Bomb** for Sweet Sam. Now you can press **Space** once per life to hide from the bees for five seconds.

Each cabinet has three prizes. Once you buy one, it hangs on the wall by that cabinet and works on every future run.

Saving up for something? Press **P** at the counter to pin a prize. The payout screen will show how close you are.

<br clear="right">

## How to play

Face a cabinet to hear a few bars of its theme. Watch the scoreboard for your best score, the house score and a stamp challenge. Press **Space** to spend a token and play.

| Keys                | Action                                |
| ------------------- | ------------------------------------- |
| Arrow keys or WASD  | Move or choose a menu item            |
| Space, E or Enter   | Play, interact, jump, fire or confirm |
| P                   | Pin or unpin a prize at the counter   |
| Esc, Q or Backspace | Pause or go back                      |

**Beat the house score on all three cabinets to win the arcade.** Each cabinet also has a stamp to earn. Complete its challenge and finish the run to light up the cabinet. All three stamps unlock gold crowns.

<details>
<summary>Stamp challenges, special moves and replays</summary>

- **Brass Monkey** — Clear the girder floor for the stamp. Press Space to jump or skip a repeat intro. Hold Down by a wrench to smash hazards for ten seconds. You can’t jump or climb while swinging it.
- **Sweet Sam** — Catch one bee for the stamp. Eat a honey pot first, then catch more sleepy bees in a row to double the points with each catch.
- **Firefly** — Hit all eight enemies in one challenge wave for the stamp. Hold Space to fire. With the Firecracker prize, tap Up twice on a regular stage to clear the sky. You start each run with one charge and can refill it with 16 hits in a Challenging Stage.

Each token buys one run, including replays. Finish it for one ticket per 250 points, with a minimum of one. Quitting early forfeits the payout. Press Space to skip the count, then use Left or Right to choose the hub or a replay and Space to confirm.

**Out of tokens?** Free play still earns stamps and high scores but pays no tickets. The change machine on the right sells tokens for five tickets each. If you’re out of tokens and have fewer than five tickets, it takes whatever you have left, even zero.

</details>

**Continue** restores your position, wallet, stamps, prize goal and high scores in the same browser. A run in progress ends when you close the tab.

## Inside the cabinets

Arcade started as a [Go game compiled to WebAssembly](docs/adr/0001-typescript-and-bun-on-canvas.md). The browser version runs on TypeScript and Canvas 2D with no runtime dependencies.

- **One clock for all three games.** The [game loop](src/engine/loop.ts) advances 60 ticks per second, independent of the display’s refresh rate. Visual effects use a [separate random sequence](src/engine/rng.ts), so adding particles won’t change where a bee turns. The GIFs above came from scripted inputs on the live game, sampled every other tick through its [test hook](src/engine/testhook.ts).
- **A shared wallet.** Each [cabinet](src/game/minigames.ts) declares its controls, prizes and how to start a run. The [wallet](src/arcade/wallet.ts) handles payouts and high scores. The [Sweet Sam rules](src/sweet-sam/advantages.ts) set the Smoke Bomb’s duration to 300 ticks.
- **Art and sound from text.** The [bear and bees](src/sweet-sam/art.ts) are grids of letters in GrafxKid’s [Sweetie 16](https://lospec.com/palette-list/sweetie-16) palette. The [chiptunes](src/ui/sounds.ts) are sequences of notes. Bun scripts generate PNGs and WAVs, and tests catch any drift between the source and the committed files.

Explore [Brass Monkey](src/brass-monkey/) · [Sweet Sam](src/sweet-sam/) · [Firefly](src/firefly/) · [Design decisions](docs/adr/) · [Port notes](docs/port-notes.md)

## Run locally

With [Bun](https://bun.sh/) 1.4.2 installed, run these commands from the repository root.

```sh
bun install --frozen-lockfile
bun run dev
```

Open `http://localhost:3000`. Add `?scene=game` to start in the arcade room or `?debug` to expose `window.__arcade`. Press Shift+P to toggle hitboxes and the debug panel.

<details>
<summary>Tests, builds and asset tools</summary>

```sh
bun test         # test game logic without a browser
bun run check    # typecheck, lint, check formatting and unused code, test and build
bun run build    # bundle the game into dist/
bun run preview  # serve the production build
bun run format   # format the source
bun run art      # regenerate pixel art
bun run sounds   # regenerate music and sound effects
bun run pixel    # inspect sprites and compare changes
```

Every push to `main` runs the full check before deploying to GitHub Pages.

[![Check and deploy](https://github.com/danmcfan/arcade/actions/workflows/deploy.yml/badge.svg)](https://github.com/danmcfan/arcade/actions/workflows/deploy.yml)

</details>

[MIT License](LICENSE) · Danny O’Brien
