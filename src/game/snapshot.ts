// Per-tick state snapshots (§4.3): every scene's `snapshot()` returns exactly
// these keys, and the test hook (`__arcade.snapshot`) hands them to tests and
// capture scripts.
//
// Conventions
// - One JSON object per tick (JSONL), written AFTER the tick's update. The
//   object written after the Nth `step()` has `tick: N` (the first is 1).
// - Go `int` fields are integers; Go `float64` fields are serialized with
//   Go's JSON encoder (shortest round-trip), compared exactly.
// - Go `nil` becomes JSON `null`; Go empty slices must serialize as `[]`,
//   never `null` (Go harness: initialize with `make`/`[]T{}`).
// - Tuples (`[x, y]`, `shake`, `dials`) are JSON arrays.
// - Directions use the Go string values "UP" | "DOWN" | "LEFT" | "RIGHT".

import type { Direction } from "../engine/input.ts";
import type { SoundEvent } from "../engine/audio.ts";
import type { SoftwareName } from "./software.ts";
import type { PrizeId } from "../arcade/prizes.ts";
import type { NoticeKind } from "../arcade/changeMachine.ts";
import type { HighScores } from "../arcade/wallet.ts";
import type { Faced } from "../arcade/update.ts";

/** Fields every top-level scene snapshot carries. */
export interface SceneSnapshotBase {
  /** Number of `step()` calls completed (1 after the first tick). */
  tick: number;
  /** `rng.state()` (uint32) after the tick: catches any change in random-call order. */
  rng: number;
}

// ---------------------------------------------------------------------------
// game (internal/game + internal/arcade)

/** Title image shown by the hub: Go `State.imageTitle` (nil → null). */
export type ArcadeTitle = "brassMonkey" | "sweet" | "firefly";

export interface ArcadePlayerSnapshot {
  /** `entity.X` (float64). */
  x: number;
  /** `entity.Y` (float64). */
  y: number;
  /** `entity.Direction` (arcade.Direction string). */
  dir: Direction;
  /** `entity.Frame` (float64). */
  frame: number;
}

export interface ArcadeSnapshot {
  player: ArcadePlayerSnapshot;
  /** `State.melodyPlaying`. */
  melodyPlaying: boolean;
  /** What the scoreboard names (`faced`): a cabinet title, "prizeCounter", "changeMachine", or null for the counts. */
  faced: Faced | null;
  /** `State.notice`'s kind: what the scoreboard flashes after a press of the change machine, or null. */
  notice: NoticeKind | null;
  /**
   * `State.imageTitle`: the Brass Monkey title (`imageTitleBrassMonkey` here) → "brassMonkey",
   * `ImageTitleSweet` → "sweet", `ImageTitleFirefly` → "firefly", nil → null.
   */
  title: ArcadeTitle | null;
  /** The player's high score on each machine (Go had one `State.HighScore`). */
  highScores: HighScores;
  /** Tokens left (no Go original); 0 means the next cabinet start is free play. */
  tokens: number;
  /** Tickets won so far (no Go original). */
  tickets: number;
  /**
   * Prizes the player owns, in catalogue order (no Go original, #22). The
   * key is absent while they own none, so the traces recorded before prizes
   * existed (which own none) still match key for key.
   */
  prizes?: PrizeId[];
  stamps?: SoftwareName[];
  pin?: PrizeId;
  celebration?: number;
  /**
   * The arcade win (#143): "banner" from the run that won it until the action
   * key closes the scoreboard's banner, then "won". Absent until the player
   * has had it, so older traces still match key for key.
   */
  arcadeWin?: "banner" | "won";
}

/** How the running minigame was started (`RunKind` in src/arcade/wallet.ts). */
export type RunKindSnapshot = "paid" | "free" | "direct";

/**
 * A menu the Game shows: over a minigame, the minigame pause menu, its
 * controls panel or the payout; over the hub, the prize counter menu.
 */
export type GameMenu = "paused" | "controls" | "payout" | "prizeCounter";

export interface GameSnapshot extends SceneSnapshotBase {
  /** `Game.debugMode`. */
  debug: boolean;
  /** Name of the active `Game.software` after the tick, or null in the hub. */
  software: SoftwareName | null;
  arcade: ArcadeSnapshot;
  /** How the running minigame was started, or null in the hub (no Go original). */
  run: RunKindSnapshot | null;
  /** Present only during the skippable cabinet title, before gameplay advances. */
  cabinetTitleTick?: number;
  /** The menu over the minigame or the hub, or null (no Go original). */
  menu: GameMenu | null;
  /**
   * Selected item of the minigame pause menu (RESUME, CONTROLS, QUIT GAME)
   * or the prize counter (0-8 the prize shelf row by row, 9 CLOSE;
   * `closeCursor` in ./menus.ts). Stays 1 (CONTROLS) while
   * the controls panel shows; 0 in the hub, the running minigame and the
   * payout.
   */
  cursor: number;
  /** The payout while it shows, else null. */
  payout: PayoutSnapshot | null;
  /** Snapshot of the active software (matches `software`), or null in the hub. */
  sw: SoftwareSnapshot | null;
  /**
   * Sound events in call order ("play:start", "rewind:laser", …) emitted
   * since the end of the previous tick. For tick 1 this also includes events
   * emitted while constructing the game and its initial software (Sweet Sam's
   * `StartState.OnEnter` plays "rewind:start", "play:start" at construction).
   * Go harness: install `OnSoundEvent` before `game.New(...)`, flush the
   * buffer into each tick's snapshot.
   */
  sounds: SoundEvent[];
}

/** The payout menu (src/game/payout.ts): no Go original. */
export interface PayoutSnapshot {
  /** Final score stays put while tickets count up. */
  replay?: true;
  score: number;
  /** Tickets shown so far; spins up to `total`. */
  tickets: number;
  /** Tickets this run pays (already added to `arcade.tickets`). */
  total: number;
  /** The run was free play: it pays nothing. */
  freePlay: boolean;
  /** The numbers or their reels are still moving; Space skips to the totals. */
  counting: boolean;
}

// ---------------------------------------------------------------------------
// sweetSam (the Go port's Sweet Sam package)

/** Go `StateID` values. */
export type SweetSamStateId =
  "START" | "PLAY" | "PAUSE" | "DEATHWAIT" | "FINALDEATHWAIT" | "GAMEOVER" | "LEVELCLEAR" | "INTERMISSION";

/** Enemy identity; Go compares `e.color` against `colorRed`, `colorPink`, `colorTeal`, `colorOrange`. */
export type SweetSamEnemyKind = "red" | "pink" | "teal" | "orange";

export interface SweetSamPlayerSnapshot {
  /** `Entity.X`. */
  x: number;
  /** `Entity.Y`. */
  y: number;
  /** `Entity.Direction`. */
  dir: Direction;
  /** `Entity.Frame` (float64). */
  frame: number;
  /** `Entity.Hidden`. */
  hidden: boolean;
  /** `Entity.Velocity`. */
  velocity: number;
  /** The tapped turn waiting for a junction's cornering window ("" when none). */
  turn: Direction | "";
  /** Whether the bear is cornering round a junction. */
  cornering: boolean;
}

export interface SweetSamEnemySnapshot {
  /** From `Entity.color` (see `SweetSamEnemyKind`). */
  kind: SweetSamEnemyKind;
  /** `Entity.X`. */
  x: number;
  /** `Entity.Y`. */
  y: number;
  /** `Entity.Direction`. */
  dir: Direction;
  /** `Entity.Frame` (float64). */
  frame: number;
  /** `Entity.Velocity`. */
  velocity: number;
  /** `Entity.BlueFrames`. */
  blue: number;
  /** `Entity.FlashFrames`. */
  flashFrames: number;
  /** `Entity.Flash`. */
  flash: boolean;
  /** `Entity.home`. */
  home: boolean;
  /** `Entity.dotMinimum`. */
  dotMin: number;
  /** `Entity.held`. */
  held: boolean;
  /** `Entity.eyes`. */
  eyes: boolean;
  /** `Entity.reverseDirection`. */
  reverse: boolean;
  /** `Entity.leaveRight`: the bee leaves the home RIGHT, not LEFT. */
  leaveRight: boolean;
  /** `Entity.reverseTile` as `[x, y]`. */
  reverseTile: [number, number];
}

export interface SweetSamPopupSnapshot {
  /** `bonusEatPopup.x`. */
  x: number;
  /** `bonusEatPopup.y`. */
  y: number;
  /** `bonusEatPopup.frameIdx`. */
  frameIdx: number;
  /** `bonusEatPopup.ticksRemain`. */
  ticks: number;
}

/**
 * One rolling digit: `[SettledDigit, active, from, to, t]` from `DigitReel`
 * (`SettledDigit`, `active`, `from`, `to` ints/bool; `t` float64).
 */
export type SweetSamDialSnapshot = [settled: number, active: boolean, from: number, to: number, t: number];

export interface SweetSamSnapshot {
  /** `stateMachine.CurrentID()`. */
  state: SweetSamStateId;
  player: SweetSamPlayerSnapshot;
  /** The Level's `enemies` in slice order (red, pink, teal, orange as built by `newEnemies`). */
  enemies: SweetSamEnemySnapshot[];
  /** Number of non-nil entries in the Level's `items`. */
  items: number;
  /**
   * FNV-1a 32-bit (`fnv1a32` in src/engine/gomath.ts) over the indexes of the
   * non-nil `items` entries, ascending, each as a little-endian uint32.
   */
  itemsHash: number;
  /** The Level's `score`. */
  score: number;
  /** The Level's `lives`. */
  lives: number;
  /** `SweetSamSoftware.dials.highScore`. */
  highScore: number;
  /** The Level's `modeIndex`. */
  modeIndex: number;
  /** The Level's `modeCurrent` as the Go `mode` int: 0 = modeScatter, 1 = modeChase. */
  mode: number;
  /** The Level's `modeTicks`. */
  modeTicks: number;
  /** The Level's `release`. */
  release: { globalDots: number | null; idleTicks: number; elroySuspended: boolean };
  /** The Level's `pauseTicks`. */
  pauseTicks: number;
  /** The Level's `eatPauseTicks`. */
  eatPauseTicks: number;
  /** The Level's `startTicks`. */
  startTicks: number;
  /** `StartState.respawnBlinkRemaining` (the registered START state's field, whatever the current state). */
  respawnBlinkRemaining: number;
  /** The Level's `scaredEatAwardNext`. */
  scaredEatAwardNext: number;
  /** The Level's `bonusEatPopups` in slice order. */
  popups: SweetSamPopupSnapshot[];
  /**
   * Camera: `[shakeOffsetX, shakeOffsetY, shakeTicksRemaining, shakeIntensity]`.
   */
  shake: [ox: number, oy: number, ticks: number, intensity: number];
  /**
   * Count of pool entries with `Particle.Active`. Particle positions are
   * deliberately excluded: they come from `Sin/Cos` (fact 3).
   */
  particlesActive: number;
  /** The Level's `pelletAnimTick`. */
  pelletAnimTick: number;
  /** 12 dials: `scoreDial[0..5]` then `highScoreDial[0..5]`. */
  dials: SweetSamDialSnapshot[];
  /** The level being played, from 1 (#47). */
  level: number;
  /** The maze is drawn in its flash colours this tick (the level-clear flash). */
  mazeFlash: boolean;
  /** The bonus flower: ticks it has left (0 = not there) and how many have appeared on this level. */
  flower: { ticks: number; shown: number };
  /** The points of the bonus flower just eaten, and the ticks they still show; null when none. */
  flowerPopup: { points: number; ticks: number } | null;
  /** The bear's death frame (0 dazed, 1 sinking, 2 flat, 3 puddle) during a death wait; null otherwise. */
  deathFrame: number | null;
  stamp?: true;
  smoke?: { bombs: number; ticks: number };
}

// ---------------------------------------------------------------------------
// firefly (internal/firefly)

/** Firefly enemy kinds (`EnemyKind` in src/firefly/rules.ts). */
export type FireflyEnemyKind = "moth" | "wasp" | "owl" | "morph";

/** A Firefly banner in mid-field (`Banner` in src/firefly/rules.ts). */
export type FireflyBanner =
  { kind: "player" } | { kind: "stage"; stage: number } | { kind: "challenging" } | { kind: "ready" };

/**
 * Where an enemy is in its life: waiting to fly in, on its entry curve,
 * flying straight to its slot, in the formation, diving at the firefly, or
 * (an Owl) hovering low with its tractor beam on.
 */
export type FireflyEnemyState = "waiting" | "entering" | "joining" | "formation" | "diving" | "beaming";

export interface FireflyEnemySnapshot {
  kind: FireflyEnemyKind;
  /** Its formation slot: row (0 at the top) and column; on a Challenging Stage, its wave and place in it. */
  row: number;
  col: number;
  state: FireflyEnemyState;
  x: number;
  y: number;
  /** Its last move, which the sprite faces. */
  dx: number;
  dy: number;
  /** Spark hits it can still take (an Owl at 1 is hurt). */
  hp: number;
  /** Ticks left of its hit effect once killed, else 0. */
  deadFrames: number;
  /** It dove and is not back in the formation yet: a kill scores the diving points. */
  outOfFormation: boolean;
  /** A Wasp flying beside a diving Owl as its escort. */
  escorting: boolean;
  /** An Owl's escorts shot down on its current dive: its kill scores the escort-kill bonus. */
  escortsKilled: number;
}

export interface FireflyShotSnapshot {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export interface FireflySnapshot {
  /** The stage being played (1 is the first). */
  stage: number;
  /** Ticks since the stage started; "STAGE n" shows for the first `stageIntroTicks`. */
  stageTick: number;
  /** Lives left, the firefly in play included. */
  lives: number;
  /** The score that pays the next extra life. */
  nextLife: number;
  score: number;
  /** The run is over: `gameOver()`. */
  over: boolean;
  /** The firefly's centre. */
  player: { x: number; y: number };
  /** Ticks until the firefly comes back (or the run ends) after losing a life; 0 while it is in play. */
  respawn: number;
  /** Ticks until the firefly can shoot again. */
  fireDelay: number;
  /** Sparks in flight: their centres. */
  sparks: { x: number; y: number }[];
  /** Every enemy of the stage still alive or showing its hit effect, in formation order. */
  enemies: FireflyEnemySnapshot[];
  /** Enemy shots in flight: centre and velocity. */
  shots: FireflyShotSnapshot[];
  /** Escort-kill bonuses showing: the points, where the Owl was shot, and ticks left. */
  bonuses: { points: number; x: number; y: number; ticks: number }[];
  /** Ticks until the next dive may start. */
  diveTimer: number;
  /** The formation's x offset this tick: 0 once it breathes. */
  sway: number;
  /** Whether the formation is swaying while it fills, or breathing once full. */
  formationPhase: "sway" | "breathe";
  /** The firefly lost to the tractor beam is being pulled up (only while respawning); absent otherwise. */
  captured?: true;
  /** The captured firefly above its Owl (the Owl's row and column, none once hostile); absent while there is none. */
  captive?: { row?: number; col?: number; x: number; y: number; hostile: boolean };
  /** A rescued captive docked beside the firefly. */
  dual?: true;
  /** Sparks fired this run, and sparks that hit an enemy or a captive: the -RESULTS- screen. */
  shotsFired: number;
  firecrackers?: number;
  glowTicks?: number;
  stamp?: true;
  hits: number;
  /** On a Challenging Stage: enemies shot down, and ticks left of the "NUMBER OF HITS" tally (0 while it flies). */
  challenge?: { hits: number; tally: number };
  /** Ticks left of the -RESULTS- screen after GAME OVER; 0 otherwise. */
  results: number;
  /** The banner in mid-field (src/firefly/rules.ts), or null. */
  banner: FireflyBanner | null;
}

// ---------------------------------------------------------------------------
// brassMonkey (the Go port's Brass Monkey package)

/** A smash's points showing, where the hazard was. */
export interface BrassMonkeySmashSnapshot {
  x: number;
  y: number;
  points: number;
}

/** A gear, an ember, a pan or a spring (`Hazard` in src/brass-monkey/play.ts). */
export interface BrassMonkeyHazardSnapshot {
  kind: "gear" | "ember" | "pan" | "spring";
  x: number;
  y: number;
  dir: -1 | 1;
  footing: "ground" | "air" | "climb";
  /** A hot gear lights the furnace when it reaches it. */
  hot: boolean;
  /** A wild gear drops through the girders towards the monkey. */
  wild: boolean;
}

/** A collected bolt's points, shown where it was. */
export interface BrassMonkeyPopupSnapshot {
  /** Across, where the bolt was. */
  x: number;
  /** Down, where the bolt was. */
  y: number;
  /** The score shown. */
  points: number;
  /** Ticks left before it fades. */
  ticks: number;
}

/** Brass Monkey's run (`Run` in src/brass-monkey/play.ts); x is the monkey's middle and y the row its foot stands on. */
export interface BrassMonkeySnapshot {
  phase: "intro" | "howHigh" | "play" | "dying" | "clear" | "escape" | "over";
  phaseTicks: number;
  /** The Gnomes the "How high can you get?" screen stacks before this floor: its position in the loop plus 1. */
  howHighStack: number;
  /** 0 the girder floor, 1 the conveyor floor, 2 the elevator floor, 3 the rivet floor. */
  floor: number;
  /** Escapes so far: each loop is harder. */
  loop: number;
  lives: number;
  score: number;
  highScore: number;
  bonus: number;
  x: number;
  y: number;
  footing: "ground" | "air" | "climb";
  vy: number;
  /** The walk cycle (0 up to 4), or the climb (0 up to 2). */
  frame: number;
  left: boolean;
  moving: boolean;
  hazards: BrassMonkeyHazardSnapshot[];
  /** Whether each of the floor's bolts has been collected. */
  bolts: boolean[];
  /** Whether each of the rivet floor's rivets has been pulled; empty on the other floors. */
  rivets: boolean[];
  /** Ticks left holding the wrench; 0 without it. */
  wrench: number;
  /** Whether each of the floor's wrenches has been picked up. */
  wrenches: boolean[];
  /** The smashes whose points are showing, where each hazard was. */
  smashes: BrassMonkeySmashSnapshot[];
  /** Points floating where bolts were just collected, with the ticks each has left. */
  popups: BrassMonkeyPopupSnapshot[];
  /** A hot gear has reached the floor's furnace since the floor (re)started. */
  furnaceLit: boolean;
  gearTimer: number;
  emberTimer: number;
  /** The lift platforms on the elevator floor, each its left edge and top; empty on the other floors. */
  lifts: { x: number; y: number }[];
  /** The Gnome's top, in px from the floor's top: it climbs away as a floor clears, and falls at the loop's end. */
  gnomeY: number;
  canSkip?: true;
  rivetReaction?: number;
  stamp?: true;
}

/** What `Software.snapshot()` returns; `GameSnapshot.software` says which. */
export type SoftwareSnapshot = SweetSamSnapshot | FireflySnapshot | BrassMonkeySnapshot;

// ---------------------------------------------------------------------------
// title (src/title): no Go original.

/** Which screen the title scene shows. */
export type TitlePhase = "menu" | "confirm" | "intro" | "playing" | "paused" | "controls";

export interface TitleSnapshot extends SceneSnapshotBase {
  phase: TitlePhase;
  /** Labels of the menu on screen ("menu", "confirm" and "paused" phases), else []. */
  items: string[];
  /** Index into `items` of the selected entry (0 when there is no menu). */
  cursor: number;
  /** A save exists, so "Continue" can be chosen. */
  canContinue: boolean;
  /** The hosted Game's snapshot once a game is running, else null. */
  game: GameSnapshot | null;
}

/** What `Scene.snapshot()` returns. */
export type SceneSnapshot = TitleSnapshot | GameSnapshot;
