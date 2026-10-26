// Port of the Go Sweet Sam minigame's state.go (docs/port-notes.md gives its old Go name).

import { dropEaten, elroyStep, noDropEaten } from "./release.ts";
import type { Input } from "../engine/input.ts";
import type { SweetSamStateId } from "../game/snapshot.ts";
import { framesPerSecond } from "./constants.ts";
import {
  cameraShakeEnemyEatIntensity,
  cameraShakeEnemyEatTicks,
  cameraShakePowerPelletIntensity,
  cameraShakePowerPelletTicks,
} from "./camera.ts";
import {
  particleBurstBeeEatenCount,
  particleBurstPlayerEatenCount,
  particleColorRed,
  particleColorCyan,
} from "./particle.ts";
import {
  bonusEatFrameCount,
  resetScaredEatAwardIfNobodyScared,
  scaredBeeEatPoints,
  spawnBonusEatIndicator,
} from "./bonusEat.ts";
import { inTunnel, isSleepy, newItems, pointToTile, tileEq, type Entity, type Tile } from "./entity.ts";
import {
  applyInput,
  becomeEyes,
  deathFrameAt,
  deathRoundDelayTicks,
  findTarget,
  moveEyes,
  restartAfterDeath,
  restartRound,
  startTicks,
  updateBlue,
  updateDirection,
  updateFrame,
  moveEntity,
  winner,
} from "./update.ts";
import { itemsEaten, updateFlower } from "./flower.ts";
import type { Board } from "./board.ts";
import { smokeTicks } from "./advantages.ts";
import { intermissionAfter, intermissionPoses, type IntermissionPose, type IntermissionScene } from "./intermission.ts";

export type StateID = SweetSamStateId;

export const stateIDStart: StateID = "START";
export const stateIDPlay: StateID = "PLAY";
export const stateIDPause: StateID = "PAUSE";
export const stateIDDeathWait: StateID = "DEATHWAIT";
export const stateIDFinalDeathWait: StateID = "FINALDEATHWAIT";
export const stateIDGameOver: StateID = "GAMEOVER";
export const stateIDLevelClear: StateID = "LEVELCLEAR";
export const stateIDIntermission: StateID = "INTERMISSION";

/** Ticks everything stops while the maze flashes after a level is cleared. */
export const levelClearTicks = framesPerSecond * 2;
/** Ticks the maze shows each colour while it flashes. */
export const levelClearFlashTicks = 12;

/**
 * How many START-state frames each visible or hidden slice lasts during
 * respawn blink. Lower = faster blink.
 */
export const playerRespawnBlinkToggleFrames = 15;

export function respawnBlinkHiddenForElapsed(elapsedFrames: number): boolean {
  return Math.trunc(elapsedFrames / playerRespawnBlinkToggleFrames) % 2 === 0;
}

/** Every game state implements this. */
export interface State {
  /** The "start trigger" called when entering the state. */
  onEnter(): void;
  /** Runs every frame; returns the next state's ID, or the current one to stay. */
  update(i: Input): StateID;
  /** Cleanup when moving out of this state. */
  onExit(): void;
}

/** Manages the current state and handles transitions. */
export class StateMachine {
  private readonly states = new Map<StateID, State>();
  private currentState: State | null = null;
  private currentID: StateID | "" = "";

  registerState(id: StateID, state: State): void {
    this.states.set(id, state);
  }

  /** Forces a transition, triggering exit and enter behaviors. */
  changeState(nextID: StateID): void {
    if (this.currentState !== null) {
      this.currentState.onExit();
    }
    const nextState = this.states.get(nextID);
    if (nextState === undefined) {
      throw new Error(`State ${nextID} not registered`);
    }
    this.currentID = nextID;
    this.currentState = nextState;
    this.currentState.onEnter(); // Trigger the start behavior
  }

  /** The active state identifier ("" before the first `changeState`, like Go's zero value). */
  currentId(): StateID | "" {
    return this.currentID;
  }

  update(i: Input): void {
    if (this.currentState === null) {
      return;
    }
    const nextID = this.currentState.update(i);
    if (nextID !== this.currentID) {
      this.changeState(nextID);
    }
  }
}

/** Active when a new round starts. */
export class StartState implements State {
  /** Counts down START frames while the player blink-in plays. */
  respawnBlinkRemaining = 0;

  private readonly s: Board;

  constructor(s: Board) {
    this.s = s;
  }

  onEnter(): void {
    this.s.startTicks = startTicks;
    this.respawnBlinkRemaining = startTicks;

    this.s.player.hidden = respawnBlinkHiddenForElapsed(0);

    this.s.sound("sweetStart");
  }

  update(_i: Input): StateID {
    if (this.s.startTicks > 0) {
      if (this.respawnBlinkRemaining > 0) {
        const elapsed = startTicks - this.respawnBlinkRemaining;
        this.s.player.hidden = respawnBlinkHiddenForElapsed(elapsed);
        this.respawnBlinkRemaining--;
      } else {
        this.s.player.hidden = false;
      }
      this.s.startTicks--;
      return stateIDStart;
    }
    this.s.player.hidden = false;
    return stateIDPlay;
  }

  onExit(): void {
    // After READY / intro countdown, face left for normal play (START shows the bear facing down).
    this.s.player.direction = "LEFT";
  }
}

/** Active during normal gameplay. */
/**
 * The smoke bomb (#268): a fresh press of the action button, with a bomb left
 * this life, hides the bear from the bees for `smokeTicks`. They keep chasing
 * it, but pass through it, and it can't eat a sleepy bee.
 */
function useSmokeBomb(s: Board, i: Input): void {
  const pressed = i.space && !s.spaceWasDown;
  s.spaceWasDown = i.space;
  if (s.smokeTicks > 0) s.smokeTicks--;
  if (!pressed || s.smokeBombs === 0 || s.smokeTicks > 0) return;
  s.smokeBombs--;
  s.smokeTicks = smokeTicks;
  s.sound("sweetSmoke");
}

export class PlayState implements State {
  private readonly s: Board;

  constructor(s: Board) {
    this.s = s;
  }

  onEnter(): void {
    this.s.player.hidden = false;
  }

  update(i: Input): StateID {
    const s = this.s;
    // Sleepy time pauses the scatter/chase timer (Pac-Man Dossier).
    const sleepy = s.enemies.some(isSleepy);
    if (!sleepy && s.modeTicks === 0) {
      const modes = s.values().modeSequence;
      const modeConfig = modes[s.modeIndex];
      if (modeConfig === undefined) {
        // Go: index out of range panic. Unreachable: the last mode never ends (ticks -1).
        throw new Error(`runtime error: index out of range [${s.modeIndex}] with length ${modes.length}`);
      }
      s.modeCurrent = modeConfig.mode;
      s.modeTicks = modeConfig.ticks;
      const change = s.modeIndex > 0;
      s.modeIndex++;
      // A home bee does not reverse; after a real change it leaves RIGHT (Dossier, "Home Sweet Home").
      for (const e of s.awakeBees()) {
        if (e.home) {
          e.leaveRight ||= change;
        } else {
          e.reverseDirection = true;
          e.reverseTile = pointToTile(e.x, e.y);
        }
      }
    }

    if (!sleepy && s.modeTicks > 0) {
      s.modeTicks--;
    }

    if (winner(s)) {
      return stateIDLevelClear;
    }

    const values = s.values();
    const bearVelocity = values.bearVelocity * s.advantages.playerSpeedFactor;
    s.player.velocity = bearVelocity;
    const elroy = elroyStep(s.release, values, s.items.filter((it) => it !== null).length);
    for (const e of s.enemies) {
      e.velocity = e.kind === "red" && !e.home && elroy !== null ? elroy.velocity : values.beeVelocity;
      if (isSleepy(e)) {
        // Running shoes never slow the bear down.
        s.player.velocity = Math.max(values.bearSleepyVelocity, bearVelocity);
        e.velocity = values.sleepyBeeVelocity;
      }

      if (inTunnel(e)) {
        e.velocity = values.tunnelVelocity;
      }
    }

    applyInput(s, i);
    useSmokeBomb(s, i);

    // Each bee's target this tick, for the junctions it reaches between sub-steps.
    const targets = new Map<Entity, Tile>();
    for (const e of s.enemies) {
      updateBlue(e, values.flashes);
      // Eyes steer themselves home (update.ts `moveEyes`) and cannot hurt or be eaten.
      if (e.eyes) {
        continue;
      }

      const target = findTarget(e, s.enemies, s.player, s.modeCurrent, elroy !== null);
      targets.set(e, target);
      updateDirection(e, s.corners, target);

      // D11: a bee already on the bear's tile ends the tick at once; later bees
      // skip updateBlue / updateDirection, and nothing moves or is eaten.
      if (tileEq(pointToTile(e.x, e.y), pointToTile(s.player.x, s.player.y))) {
        const caught = catchBear(s);
        if (caught !== null) {
          return caught;
        }
      }
    }

    // Tiles before moving, so a bear and a bee that swap tiles still meet.
    const bearTile = pointToTile(s.player.x, s.player.y);
    const beeTiles = new Map(s.enemies.map((e) => [e, pointToTile(e.x, e.y)]));

    // The bear stands still while it swallows; the bees keep moving.
    const bearPaused = s.eatPauseTicks > 0;
    if (bearPaused) s.eatPauseTicks--;
    for (const e of s.movingEntities()) {
      if (bearPaused && e === s.player) continue;
      updateFrame(e);
      if (e.eyes) {
        moveEyes(e, s.corners);
      } else {
        // The bear has no target: it turns only on input (applyInput).
        moveEntity(e, s.corners, targets.get(e));
      }
    }

    // At most one item is eaten per tick.
    let ate = false;
    for (let idx = 0; idx < s.items.length; idx++) {
      const item = s.items[idx];
      if (item === null || item === undefined) {
        continue;
      }

      // Pac-Man eats a dot on entering its tile, so a cornering bear still clears the junction's.
      if (!tileEq(pointToTile(item.x, item.y), pointToTile(s.player.x, s.player.y))) {
        continue;
      }

      s.items[idx] = null;

      if (item.isPellet()) {
        s.addScore(10);
        s.eatPauseTicks = 1;
        // The chomp alternates its two notes, one per honey drop.
        s.sound(itemsEaten(s) % 2 === 1 ? "sweetChompHigh" : "sweetChompLow");
      }

      if (item.isPower()) {
        s.addScore(50);
        s.eatPauseTicks = 3;
        s.sound("sweetSmoke");
        // A new honey pot starts the sleepy bee award over at 200.
        s.scaredEatAwardNext = 0;

        s.emit({ kind: "shake", ticks: cameraShakePowerPelletTicks, intensity: cameraShakePowerPelletIntensity });

        const sleepyFrames = Math.round(s.values().sleepyFrames * s.advantages.sleepyFactor);

        // Every bee turns sleepy, home ones too, but not eyes; only maze bees turn around.
        for (const e of s.awakeBees()) {
          if (!e.home) {
            e.reverseDirection = true;
            e.reverseTile = pointToTile(e.x, e.y);
          }

          e.blueFrames = sleepyFrames;
          e.flashFrames = 0;
          e.flash = false;
        }
      }

      dropEaten(s.release, s.enemies);
      ate = true;
      break;
    }
    if (!ate) {
      noDropEaten(s.release, s.enemies, s.values());
    }

    updateFlower(s);

    // Movement can bring a bee onto the bear, or swap their tiles.
    const caughtMoving = catchBear(s, bearTile, beeTiles);
    if (caughtMoving !== null) {
      return caughtMoving;
    }

    resetScaredEatAwardIfNobodyScared(s);

    return stateIDPlay;
  }

  onExit(): void {}
}

/**
 * A bee and the bear meet when they share a tile or, given the tiles before
 * this tick's movement, when they swapped tiles. Unlike Pac-Man's "Just
 * Passing Through", the bear never slips past a bee (the owner's call). Any
 * awake bee it meets catches it, even beside a sleepy one; otherwise it eats
 * one sleepy bee it meets. Eyes meet nothing, and in a smoke bomb's smoke every bee
 * passes through. Returns the next state, or null when nothing met.
 */
function catchBear(s: Board, bearBefore?: Tile, beesBefore?: ReadonlyMap<Entity, Tile>): StateID | null {
  if (s.smokeTicks > 0) {
    return null;
  }
  const bear = pointToTile(s.player.x, s.player.y);
  const met = s.enemies.filter((e) => {
    if (e.eyes) {
      return false;
    }
    const bee = pointToTile(e.x, e.y);
    if (tileEq(bee, bear)) {
      return true;
    }
    const beeBefore = beesBefore?.get(e);
    return bearBefore !== undefined && beeBefore !== undefined && tileEq(bearBefore, bee) && tileEq(beeBefore, bear);
  });
  const first = met[0];
  if (first === undefined) {
    return null;
  }
  if (met.some((e) => !isSleepy(e))) {
    return bearCaught(s);
  }
  // One sleepy bee a tick, as in Pac-Man; the others wait for the pause to end.
  eatSleepyBee(s, first);
  return stateIDPause;
}

function eatSleepyBee(s: Board, e: Entity): void {
  s.sound("sweetBee");

  s.emit({ kind: "shake", ticks: cameraShakeEnemyEatTicks, intensity: cameraShakeEnemyEatIntensity });
  s.emit({ kind: "burst", x: e.x, y: e.y, color: particleColorCyan, count: particleBurstBeeEatenCount });

  const awardIdx = Math.min(s.scaredEatAwardNext, bonusEatFrameCount - 1);
  s.addScore(scaredBeeEatPoints[awardIdx] ?? 0);
  spawnBonusEatIndicator(s, e.x, e.y, awardIdx);
  s.scaredEatAwardNext = Math.min(awardIdx + 1, bonusEatFrameCount - 1);
  becomeEyes(e);
}

function bearCaught(s: Board): StateID {
  s.sound("sweetDeath");

  s.emit({
    kind: "burst",
    x: s.player.x,
    y: s.player.y,
    color: particleColorRed,
    count: particleBurstPlayerEatenCount,
  });

  s.lives--;
  s.player.hidden = true;
  return s.lives <= 0 ? stateIDFinalDeathWait : stateIDDeathWait;
}

/** Active during a short pause (e.g., when an enemy is eaten). */
export class PauseState implements State {
  private readonly s: Board;

  constructor(s: Board) {
    this.s = s;
  }

  onEnter(): void {
    this.s.pauseTicks = framesPerSecond * 1;
  }

  update(_i: Input): StateID {
    if (this.s.pauseTicks > 0) {
      this.s.pauseTicks--;
      return stateIDPause;
    }
    return stateIDPlay;
  }

  onExit(): void {}
}

/** Holds the maze as-is after a death so the round does not restart immediately. */
export class DeathWaitState implements State {
  private readonly s: Board;

  constructor(s: Board) {
    this.s = s;
  }

  onEnter(): void {
    this.s.pauseTicks = deathRoundDelayTicks;
  }

  update(_i: Input): StateID {
    if (this.s.pauseTicks > 0) {
      this.s.pauseTicks--;
      return stateIDDeathWait;
    }
    restartAfterDeath(this.s);
    return stateIDStart;
  }

  onExit(): void {}

  /** The bear's death frame (0 dazed … 3 puddle) at this tick of the wait. */
  deathFrame(): number {
    return deathFrameAt(deathRoundDelayTicks - this.s.pauseTicks);
  }
}

/**
 * Same beat as DeathWait — hidden player, particles/sound already fired in
 * Play — then game over for the host.
 */
export class FinalDeathWaitState implements State {
  private readonly s: Board;

  constructor(s: Board) {
    this.s = s;
  }

  onEnter(): void {
    this.s.pauseTicks = deathRoundDelayTicks;
    this.s.player.hidden = true;
  }

  update(_i: Input): StateID {
    if (this.s.pauseTicks > 0) {
      this.s.pauseTicks--;
      return stateIDFinalDeathWait;
    }
    return stateIDGameOver;
  }

  onExit(): void {}

  /** The bear's death frame (0 dazed … 3 puddle) at this tick of the wait. */
  deathFrame(): number {
    return deathFrameAt(deathRoundDelayTicks - this.s.pauseTicks);
  }
}

/**
 * After the last honey drop: everything stops while the maze flashes, then
 * the next level starts with the maze refilled and everyone back home.
 */
export class LevelClearState implements State {
  private readonly s: Board;

  constructor(s: Board) {
    this.s = s;
  }

  onEnter(): void {
    this.s.pauseTicks = levelClearTicks;
    this.s.sound("sweetClear");
  }

  update(_i: Input): StateID {
    const s = this.s;
    if (s.pauseTicks > 0) {
      s.pauseTicks--;
      return stateIDLevelClear;
    }
    s.level++;
    s.items = newItems();
    s.flowersShown = 0;
    restartRound(s);
    return intermissionAfter(s.level - 1) === null ? stateIDStart : stateIDIntermission;
  }

  /** The maze shows its flash colours this tick. */
  flash(): boolean {
    return Math.trunc((levelClearTicks - this.s.pauseTicks) / levelClearFlashTicks) % 2 === 1;
  }

  onExit(): void {}
}

/**
 * A cutscene between two levels (#160), after levels 2, 5 and 9 as in
 * Pac-Man. The next level is already set up; the scene plays over a black
 * screen with its music, and the action key skips it.
 */
export class IntermissionState implements State {
  private readonly s: Board;

  constructor(s: Board) {
    this.s = s;
  }

  onEnter(): void {
    this.s.pauseTicks = intermissionAfter(this.s.level - 1)?.ticks ?? 0;
    this.s.sound("sweetStart");
  }

  update(i: Input): StateID {
    if (i.space || this.s.pauseTicks <= 0) {
      return stateIDStart;
    }
    this.s.pauseTicks--;
    return stateIDIntermission;
  }

  onExit(): void {
    this.s.pauseTicks = 0;
  }

  /** The cutscene playing (after the level before this one). */
  scene(): IntermissionScene | null {
    return intermissionAfter(this.s.level - 1);
  }

  /** The cutscene's actors at this tick. */
  poses(): IntermissionPose[] | null {
    const scene = this.scene();
    return scene === null ? null : intermissionPoses(scene, scene.ticks - this.s.pauseTicks);
  }
}

/** Active when the player runs out of lives. */
export class GameOverState implements State {
  onEnter(): void {}

  update(_i: Input): StateID {
    return stateIDGameOver;
  }

  onExit(): void {}
}
