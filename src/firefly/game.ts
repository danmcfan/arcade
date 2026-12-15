// Firefly: the Galaga-style shooter (#34). Each stage opens with "STAGE n",
// then the enemies fly in on curves to a swaying formation and break off to
// dive at the firefly, dropping shots. Headless and on ticks (ADR 0002, ADR
// 0003); every random choice goes through src/engine/rng.ts. draw.ts draws it.

import { rechargeHits, noAdvantages, type FireflyAdvantages } from "./advantages.ts";
import { sounds } from "../engine/assets.ts";
import type { Sound } from "../engine/audio.ts";
import type { Input } from "../engine/input.ts";
import * as rng from "../engine/rng.ts";
import type { Surface } from "../engine/surface.ts";
import type { FireflySnapshot } from "../game/snapshot.ts";
import type { FixedViewport } from "../game/software.ts";
import { cabinetHeight, cabinetWidth } from "../ui/cabinet.ts";
import { imageFireflyBackground } from "../engine/assets.ts";
import type { Sprite } from "../engine/image.ts";
import { ScoreDials } from "../ui/dials.ts";
import { drawFirefly, fireflyDialsAt } from "./draw.ts";
import { unsettled, type Bonus, type Captive, type Enemy, type Shot, type Spark, type Vec } from "./entity.ts";
import { newPathPatternFunc, pathLength, type BezierConfig, type Path, type PatternFunc } from "./pattern.ts";
import {
  badgesShown,
  challengeIndex,
  challengeSpacing,
  challengeGroupGap,
  challengeWaveSize,
  challengeWaves,
  isChallengingStage,
  resultsTicks,
  resultsSkipTicks,
  tallyBonus,
  tallyTicks,
  waveBonus,
  type ChallengeState,
  beamDiveChance,
  beamHeight,
  beamTicks,
  beamWidth,
  captiveHalfSize,
  captiveOffset,
  captivePoints,
  captivePullSpeed,
  diveShotMinY,
  diveWeight,
  difficulty,
  dockSpeed,
  dualOffset,
  halves,
  hostileSpeed,
  hostileSteer,
  type Difficulty,
  type EnemyKind,
  enemyHalfSize,
  enemyHp,
  enemySpeed,
  entryWaveGap,
  entryPairOffset,
  entrySpacing,
  entryWaves,
  type EntryCurve,
  fieldHeight,
  fieldWidth,
  firstShotDelay,
  formation,
  hitEffectTicks,
  morphBonus,
  morphTrioSize,
  morphChance,
  morphFromStage,
  morphSpacing,
  nextExtraLife,
  points,
  respawnTicks,
  respawnHoldTicks,
  banner,
  type Banner,
  shotCutoffMargin,
  shotSpacing,
  shotSpawnOffset,
  type Slot,
  shotSpeed,
  sparkCooldown,
  sparkSpeed,
  stageIntroTicks,
  formationPos,
  swayOffset,
  type FormationPhase,
  type FormationState,
  upDoubleTapTicks,
  flashBangTicks,
} from "./rules.ts";

/** The firefly's row and where it starts, centred. */
export const playerY = 264;
const playerHalfWidth = 8;
const playerStart: Vec = { x: fieldWidth / 2, y: playerY };
/** Where an Owl hovers to beam, in the bottom third. */
export const beamY = playerY - beamHeight;

/**
 * The curves each wave flies in on, ending at the enemy's own slot. The top
 * ones swoop down and loop round; the lower ones come in low from a side and
 * climb. `beside` is the way the second of a pair sits off the first.
 */
const entryCurves: Readonly<Record<EntryCurve, { curve: Omit<BezierConfig, "p3">; beside: Vec }>> = {
  topCentre: {
    curve: { p0: { x: 96, y: -16 }, p1: { x: 96, y: 170 }, p2: { x: 210, y: 210 } },
    beside: { x: 0, y: 0 },
  },
  lowerLeft: {
    curve: { p0: { x: -16, y: 230 }, p1: { x: 170, y: 250 }, p2: { x: 170, y: 90 } },
    beside: { x: 0, y: 1 },
  },
  lowerRight: {
    curve: { p0: { x: 240, y: 230 }, p1: { x: 54, y: 250 }, p2: { x: 54, y: 90 } },
    beside: { x: 0, y: 1 },
  },
  topRight: {
    curve: { p0: { x: 176, y: -16 }, p1: { x: 176, y: 160 }, p2: { x: 24, y: 200 } },
    beside: { x: 1, y: 0 },
  },
  topLeft: { curve: { p0: { x: 48, y: -16 }, p1: { x: 48, y: 160 }, p2: { x: 200, y: 200 } }, beside: { x: -1, y: 0 } },
};

const shift = (p: Vec, d: Vec): Vec => ({ x: p.x + d.x * entryPairOffset, y: p.y + d.y * entryPairOffset });
/** The whole path slid `dx` sideways. */
const shiftPath = (path: Path, dx: number): Path =>
  path.map((c) => ({ p0: slide(c.p0, dx), p1: slide(c.p1, dx), p2: slide(c.p2, dx), p3: slide(c.p3, dx) }));
const slide = (p: Vec, dx: number): Vec => ({ x: p.x + dx, y: p.y });
const mirror = (p: Vec): Vec => ({ x: fieldWidth - p.x, y: p.y });
/** Where the second of a pair flies: mirrored on a split wave, else `beside` the first. */
const partner = (split: boolean, p: Vec, beside: Vec): Vec => (split ? mirror(p) : shift(p, beside));

/** Where a dive aims: the firefly's x, give or take this much. */
const diveAimSpread = 24;
/** A diving Moth leaves the screen this far below the bottom, then comes back in from above. */
const offscreenMargin = 24;

/** An Owl's escorts: Wasps from slots this close under it (in x), flying this far either side of it. */
const maxEscorts = 2;
const escortReach = 16;
const escortOffset = 16;

/** Ticks the escort-kill bonus shows where the Owl was shot. */
export const bonusTicks = 60;

const pathFuncs = new WeakMap<Path, PatternFunc>();

/** The path's curve func, built once per path. */
function pathFunc(path: Path): PatternFunc {
  let f = pathFuncs.get(path);
  if (f === undefined) {
    f = newPathPatternFunc(path);
    pathFuncs.set(path, f);
  }
  return f;
}

function followPath(e: Enemy, path: Path, speed = enemySpeed): void {
  e.path = path;
  e.t = 0;
  e.tStep = speed / Math.max(1, pathLength(path));
}

/** Height of the loop a diving Moth flies over its slot before it sweeps down. */
const mothLoopHeight = 32;

/**
 * Each kind's dive from `p0`, heading out to `side` through `p1` at the
 * firefly's x `aim`. The Owl swoops right at the firefly to eat it, then
 * flies back up. A Moth loops over its slot, then sweeps past the firefly and
 * off the bottom. A Wasp swoops down past the firefly and curves back up to
 * where it started, never leaving the field.
 */
function divePath(kind: EnemyKind, p0: Vec, p1: Vec, aim: number, side: number): Path {
  if (kind === "owl") return [{ p0, p1, p2: { x: aim, y: playerY - 100 }, p3: { x: aim, y: playerY } }];
  if (kind === "moth") {
    // Two half circles, out to `side` and up, then back down to the slot.
    const r = mothLoopHeight / 2;
    const top = { x: p0.x, y: p0.y - 2 * r };
    const k = (4 / 3) * r;
    return [
      { p0, p1: { x: p0.x + side * k, y: p0.y }, p2: { x: p0.x + side * k, y: top.y }, p3: top },
      { p0: top, p1: { x: p0.x - side * k, y: top.y }, p2: { x: p0.x - side * k, y: p0.y }, p3: p0 },
      { p0, p1, p2: { x: aim, y: playerY - 60 }, p3: { x: aim - side * 60, y: fieldHeight + offscreenMargin } },
    ];
  }
  const low = { x: aim, y: playerY - 24 };
  return [
    { p0, p1, p2: { x: aim + side * 40, y: low.y }, p3: low },
    { p0: low, p1: { x: aim - side * 40, y: low.y }, p2: { x: p0.x - side * 40, y: p0.y + 40 }, p3: p0 },
  ];
}

/** One enemy waiting to fly in along `curve`, which ends at its slot. */
function waveEnemy(slot: Slot, curve: Omit<BezierConfig, "p3">, wait: number): Enemy {
  const home = { x: slot.x, y: slot.y };
  const e: Enemy = {
    kind: slot.kind,
    row: slot.row,
    col: slot.col,
    home,
    state: "waiting",
    x: curve.p0.x,
    y: curve.p0.y,
    dx: 0,
    dy: 1,
    hp: enemyHp[slot.kind],
    deadFrames: 0,
    wait,
    path: null,
    t: 0,
    tStep: 0,
    shotsLeft: 0,
    shotTimer: 0,
    beamTicks: 0,
    outOfFormation: false,
    escortOf: null,
    escortDx: 0,
    escortsKilled: 0,
    trio: null,
    wave: null,
  };
  followPath(e, [{ ...curve, p3: home }]);
  return e;
}

/** Where each entry curve starts, off the field: the Challenging Stage's groups fly in from the same places. */
export function entryOrigins(): Record<EntryCurve, Vec> {
  const { topCentre, lowerLeft, lowerRight, topRight, topLeft } = entryCurves;
  return {
    topCentre: topCentre.curve.p0,
    lowerLeft: lowerLeft.curve.p0,
    lowerRight: lowerRight.curve.p0,
    topRight: topRight.curve.p0,
    topLeft: topLeft.curve.p0,
  };
}

/** The four compass points of a circle, clockwise on the screen (y points down): right, bottom, left, top. */
const compass: readonly Vec[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];
/** How far a quarter circle's control points sit from its ends, as a fraction of the radius. */
const quarterK = 0.5523;

/**
 * A full loop of radius `r` about `c`, from compass point `from` (0 right, 1
 * bottom, 2 left, 3 top) back to it, turning clockwise on the screen
 * (`turn` 1) or anticlockwise (-1). Four quarter-circle curves.
 */
function loop(c: Vec, r: number, from: number, turn: 1 | -1): Path {
  const at = (i: number): Vec => {
    const d = compass[(((from + turn * i) % 4) + 4) % 4] ?? { x: 0, y: 0 };
    return { x: c.x + d.x * r, y: c.y + d.y * r };
  };
  // The heading at a point of the loop: a quarter turn on from its radius.
  const ahead = (p: Vec): Vec => ({ x: (-(p.y - c.y) / r) * turn, y: ((p.x - c.x) / r) * turn });
  const k = quarterK * r;
  return [0, 1, 2, 3].map((i) => {
    const p0 = at(i);
    const p3 = at(i + 1);
    const h0 = ahead(p0);
    const h3 = ahead(p3);
    return { p0, p1: { x: p0.x + h0.x * k, y: p0.y + h0.y * k }, p2: { x: p3.x - h3.x * k, y: p3.y - h3.y * k }, p3 };
  });
}

/** The radius of a Challenging Stage loop. */
const challengeLoopRadius = 28;
/** Off the far edge, where a Challenging Stage group leaves the field for good. */
const exitMargin = 32;

/**
 * A Challenging Stage group's path: Galaga-style, it flies in from an entry
 * origin, loops once through the middle of the screen and swoops off the far
 * edge. `beside` is where the second of each pair flies, `entryPairOffset` px off.
 */
interface ChallengeGroup {
  path: Path;
  beside: Vec;
}

/** Down from the top centre, an anticlockwise loop at y 122-178, out off the right edge. */
const fromTopCentre: ChallengeGroup = {
  path: [
    { p0: { x: 96, y: -16 }, p1: { x: 96, y: 40 }, p2: { x: 96, y: 100 }, p3: { x: 96, y: 150 } },
    ...loop({ x: 96 + challengeLoopRadius, y: 150 }, challengeLoopRadius, 2, -1),
    {
      p0: { x: 96, y: 150 },
      p1: { x: 96, y: 200 },
      p2: { x: 180, y: 230 },
      p3: { x: fieldWidth + exitMargin, y: 190 },
    },
  ],
  beside: { x: 1, y: 0 },
};

/** In low from the left, a climbing loop at y 134-190, out off the right edge. */
const fromLowerLeft: ChallengeGroup = {
  path: [
    { p0: { x: -16, y: 230 }, p1: { x: 30, y: 230 }, p2: { x: 70, y: 190 }, p3: { x: 112, y: 190 } },
    ...loop({ x: 112, y: 190 - challengeLoopRadius }, challengeLoopRadius, 1, -1),
    {
      p0: { x: 112, y: 190 },
      p1: { x: 160, y: 190 },
      p2: { x: 200, y: 130 },
      p3: { x: fieldWidth + exitMargin, y: 110 },
    },
  ],
  beside: { x: 0, y: 1 },
};

/** Down from the top right, a clockwise loop at y 112-168, out off the left edge. */
const fromTopRight: ChallengeGroup = {
  path: [
    { p0: { x: 176, y: -16 }, p1: { x: 176, y: 40 }, p2: { x: 176, y: 100 }, p3: { x: 176, y: 140 } },
    ...loop({ x: 176 - challengeLoopRadius, y: 140 }, challengeLoopRadius, 0, 1),
    { p0: { x: 176, y: 140 }, p1: { x: 176, y: 190 }, p2: { x: 80, y: 230 }, p3: { x: -exitMargin, y: 190 } },
  ],
  beside: { x: 1, y: 0 },
};

const mirrorPath = (path: Path): Path =>
  path.map((c) => ({ p0: mirror(c.p0), p1: mirror(c.p1), p2: mirror(c.p2), p3: mirror(c.p3) }));
const mirrorGroup = (g: ChallengeGroup): ChallengeGroup => ({
  path: mirrorPath(g.path),
  beside: { x: -g.beside.x, y: g.beside.y },
});

/** The 5 groups in the order they fly: the lower right and top left groups mirror the two before them. */
const challengeGroups: readonly ChallengeGroup[] = [
  fromTopCentre,
  fromLowerLeft,
  mirrorGroup(fromLowerLeft),
  fromTopRight,
  mirrorGroup(fromTopRight),
];

/** Each group's kinds, first and second of its pairs; later Challenging Stages rotate them. */
const challengeKinds: readonly (readonly [EnemyKind, EnemyKind])[] = [
  ["moth", "moth"],
  ["wasp", "wasp"],
  ["owl", "wasp"],
  ["wasp", "moth"],
  ["moth", "wasp"],
];

/** Challenging Stage enemies fly a little slower than an entry, at this many times `enemySpeed`, so all 40 can be hit. */
const challengeSpeedFactor = 0.9;

/** The whole path moved by `d`. */
const movePath = (path: Path, d: Vec): Path => {
  const m = (p: Vec): Vec => ({ x: p.x + d.x, y: p.y + d.y });
  return path.map((c) => ({ p0: m(c.p0), p1: m(c.p1), p2: m(c.p2), p3: m(c.p3) }));
};

/**
 * A Challenging Stage: 5 groups of 8 that fly through and away
 * (`challengeGroups`). A group is one train of 4 pairs flying side by side on
 * one path; the next group sets off once it has mostly gone.
 */
export function newChallengeEnemies(stage: number): Enemy[] {
  const index = challengeIndex(stage);
  const speed = enemySpeed * challengeSpeedFactor;
  let start = stageIntroTicks;
  return Array.from({ length: challengeWaves }, (_, w) => {
    const group = challengeGroups[w] ?? fromTopCentre;
    const groupStart = start;
    start += Math.ceil(pathLength(group.path) / speed) + challengeGroupGap;
    const wave = { kills: 0 };
    const kinds = challengeKinds[(w + index) % challengeKinds.length] ?? ["moth", "moth"];
    const partnerPath = movePath(group.path, {
      x: group.beside.x * entryPairOffset,
      y: group.beside.y * entryPairOffset,
    });
    return Array.from({ length: challengeWaveSize }, (_e, i) => {
      const p = i % 2 === 0 ? group.path : partnerPath;
      const from = p[0]?.p0 ?? { x: 0, y: 0 };
      const kind = kinds[Math.floor(i / 2) % 2] ?? "moth";
      const e = waveEnemy(
        { kind, row: w, col: i, x: from.x, y: from.y },
        { p0: from, p1: from, p2: from },
        groupStart + Math.floor(i / 2) * challengeSpacing,
      );
      e.wave = wave;
      // An Owl on a Challenging Stage dies in one hit.
      e.hp = 1;
      followPath(e, p, speed);
      return e;
    });
  }).flat();
}

/** A fresh stage: every slot filled, waiting to fly in wave by wave, two by two (`entryWaves`). */
export function newStageEnemies(): Enemy[] {
  const slots = formation();
  const slotAt = (ref: { row: number; col: number }): Slot => {
    const slot = slots.find((s) => s.row === ref.row && s.col === ref.col);
    if (slot === undefined) throw new Error(`no slot at row ${ref.row} col ${ref.col}`);
    return slot;
  };
  const order = (e: Enemy): number => slots.findIndex((s) => s.row === e.row && s.col === e.col);
  return (
    entryWaves
      .flatMap((wave, w) =>
        wave.pairs.flatMap((refs, p) =>
          refs.map((ref, side) => {
            const { curve: c, beside } = entryCurves[wave.curve];
            const move = (v: Vec): Vec => (side === 1 ? partner(wave.split, v, beside) : v);
            const curve = { p0: move(c.p0), p1: move(c.p1), p2: move(c.p2) };
            return waveEnemy(slotAt(ref), curve, stageIntroTicks + w * entryWaveGap + p * entrySpacing);
          }),
        ),
      )
      // In formation order, row by row, as the rest of the game keeps them.
      .toSorted((a, b) => order(a) - order(b))
  );
}

/** An enemy out on a dive of its own, escorts aside: what `Difficulty.maxDiving` caps. */
function divingOnItsOwn(e: Enemy): boolean {
  return e.deadFrames === 0 && e.escortOf === null && (e.state === "diving" || e.state === "beaming");
}

/** Faces the sprite along its last move, or down in the formation. */
function face(e: Enemy, px: number, py: number): void {
  if (e.state === "formation") {
    e.dx = 0;
    e.dy = 1;
  } else if (e.x !== px || e.y !== py) {
    e.dx = e.x - px;
    e.dy = e.y - py;
  }
}

/** The sound of a spark shooting each kind down; a morph, split from a diving Moth, dies with the Moth's. */
const hitSound = { moth: sounds.mothHit, wasp: sounds.waspHit, owl: sounds.owlKill, morph: sounds.mothHit } as const;

function play(s: Sound): void {
  s.rewind();
  s.play();
}

/**
 * The Firefly `Software`, played inside its cabinet (#15). Fields are public
 * so tests can stage states.
 */
export class FireflySoftware implements FixedViewport {
  readonly name = "firefly" as const;

  /** What the player's prizes change in this run (./advantages.ts). */
  readonly advantages: Readonly<FireflyAdvantages>;

  constructor(highScore = 0, advantages: Readonly<FireflyAdvantages> = noAdvantages) {
    this.advantages = advantages;
    this.lives = advantages.lives;
    this.firecrackers = advantages.firecrackers;
    this.dials = new ScoreDials(highScore, fireflyDialsAt);
  }

  stage = 1;
  stageTick = 0;
  lives: number;
  points = 0;
  /** The score that gives the next extra life. */
  nextLife = nextExtraLife(0);
  over = false;
  player: Vec = { ...playerStart };
  respawn = 0;
  /** Ticks the respawn has held on its last tick for enemies still in flight. */
  private respawnHeld = 0;
  fireDelay = 0;
  sparks: Spark[] = [];
  enemies: Enemy[] = newStageEnemies();
  shots: Shot[] = [];
  bonuses: Bonus[] = [];
  diveTimer = difficulty(1).diveInterval;
  /** The firefly in play was taken by a tractor beam: no burst while it respawns. */
  captured = false;
  /** The captured firefly, red, held by its Owl until the stage ends or the Owl dies. */
  captive: Captive | null = null;
  /** A rescued captive docked beside the firefly: two halves, two sparks a shot. */
  dual = false;
  /** Ticks since the run started: drives the formation's sway and breath. */
  ticks = 0;
  /** Swaying while the stage's enemies fly in, breathing once every one has arrived. */
  formationPhase: FormationPhase = "sway";
  /** `ticks` when the formation began to breathe. */
  breatheFrom = 0;
  /** Sparks fired this run, and sparks that hit something: the -RESULTS- screen. */
  shotsFired = 0;
  hits = 0;
  /** On a Challenging Stage: its hits, and ticks left of the tally once the last wave has gone (0 while it flies). */
  challenge: ChallengeState | null = null;
  /** Ticks left of the -RESULTS- screen after GAME OVER; the run ends when it reaches 0. */
  results = 0;
  /** Fire was down last tick: a skip needs a fresh press, not fire held on from play. */
  private fireWasDown = false;
  /** One charge at a time. Only the Challenging Stage can restore it. */
  private perfectWave = false;
  constellation: Vec[] = [];
  glowTicks = 0;
  trail: Vec[] = [];
  earnedStamp(): boolean {
    return this.perfectWave;
  }
  firecrackers: number;
  /** Up was down last tick: a tap is a fresh press. */
  private upWasDown = false;
  /** `ticks` at the last tap of up that has not yet made a double tap. */
  private lastUpTap = -Infinity;
  /** Ticks left of the firecracker's flash bang; it fades out as they run down. */
  flashBang = 0;
  /** The score and the hub high score this run is chasing, where Sweet Sam has them (src/ui/dials.ts). */
  readonly dials: ScoreDials;

  update(i: Input): void {
    if (this.over) return;
    if (this.glowTicks > 0) this.glowTicks--;
    if (this.respawn > 0) this.trail.length = 0;
    else {
      this.trail.unshift({ ...this.player });
      if (this.trail.length > 10) this.trail.pop();
    }
    const firePressed = i.space && !this.fireWasDown;
    this.fireWasDown = i.space;
    const upPressed = i.up && !this.upWasDown;
    this.upWasDown = i.up;
    if (this.results > 0) {
      const skip = firePressed && resultsTicks - this.results >= resultsSkipTicks;
      this.results = skip ? 0 : this.results - 1;
      if (this.results === 0) this.over = true;
      return;
    }
    if (this.challenge !== null && this.challenge.tally > 0) {
      if (--this.challenge.tally === 0) this.nextStage();
      return;
    }

    if (this.stageTick === 0) play(this.stage === 1 ? sounds.fireflyStart : sounds.stage);
    this.stageTick++;
    if (badgesShown(this.stage, this.stageTick) > badgesShown(this.stage, this.stageTick - 1)) play(sounds.badgeTick);
    this.ticks++;
    const doubleTap = upPressed && this.ticks - this.lastUpTap <= upDoubleTapTicks;
    if (upPressed) this.lastUpTap = doubleTap ? -Infinity : this.ticks;
    if (this.flashBang > 0) this.flashBang--;

    // As in Galaga, the firefly is held until the start theme ends.
    const opening = this.stage === 1 && this.stageTick <= stageIntroTicks;
    if (this.respawn === 0 && !opening) {
      this.movePlayer(i);
      if (doubleTap) this.setOffFirecracker();
    }
    this.moveSparks();
    this.moveEnemies();
    this.moveCaptive();
    this.moveShots();
    this.hitEnemies();
    this.awardExtraLives();
    if (this.respawn === 0) this.hitPlayer();
    this.endHitEffects();
    this.countDownBonuses();
    this.countDownRespawn();

    // With no lives left the run ends on this stage, even if the field is clear.
    if (this.enemies.length === 0 && this.lives > 0) {
      if (this.challenge === null) this.nextStage();
      else this.startTally(this.challenge);
    }

    this.dials.tick(this.score());
  }

  /** The formation's x offset this tick: 0 once it breathes. */
  sway(): number {
    return formationPos({ x: 0, y: 0 }, this.formation()).x;
  }

  /** Where the slot `home` is in the formation this tick. */
  private slotPos(home: { x: number; y: number }): { x: number; y: number } {
    return formationPos(home, this.formation());
  }

  private formation(): FormationState {
    return { phase: this.formationPhase, ticks: this.ticks, breatheFrom: this.breatheFrom };
  }

  /**
   * Starts the breathing once every enemy is in its slot, on a tick the sway
   * is centred so the formation does not jump.
   */
  private startBreathing(): void {
    if (this.formationPhase !== "sway" || swayOffset(this.ticks) !== 0) return;
    if (!this.enemies.every((e) => e.state === "formation" || e.deadFrames > 0)) return;
    this.formationPhase = "breathe";
    this.breatheFrom = this.ticks;
  }

  private movePlayer(i: Input): void {
    if (i.left && !i.right) this.player.x -= this.advantages.playerSpeed;
    if (i.right && !i.left) this.player.x += this.advantages.playerSpeed;
    const half = playerHalfWidth + (this.dual ? dualOffset : 0);
    this.player.x = Math.max(half, Math.min(fieldWidth - half, this.player.x));

    const cap = this.advantages.maxSparks * (this.dual ? 2 : 1);
    if (i.space && this.fireDelay === 0 && this.sparks.length < cap) {
      for (const x of halves(this.player.x, this.dual)) {
        this.sparks.push({ x, y: this.player.y - 10 });
        this.shotsFired++;
      }
      this.fireDelay = sparkCooldown;
      play(sounds.spark);
    }
    if (this.fireDelay > 0) this.fireDelay--;
  }

  private moveSparks(): void {
    for (const s of this.sparks) s.y -= sparkSpeed;
    this.sparks = this.sparks.filter((s) => s.y > -4);
  }

  private moveEnemies(): void {
    const d = difficulty(this.stage);
    for (const e of this.enemies) {
      if (e.deadFrames > 0 || e.escortOf !== null) continue;
      const px = e.x;
      const py = e.y;
      switch (e.state) {
        case "waiting":
          if (--e.wait <= 0) this.startEntry(e, d);
          break;
        case "entering":
        case "diving":
          this.stepPath(e);
          this.dropShot(e);
          break;
        case "beaming":
          this.beam(e);
          break;
        case "joining": {
          const { x: tx, y: ty } = this.slotPos(e.home);
          const dist = Math.hypot(tx - e.x, ty - e.y);
          if (dist <= enemySpeed) {
            e.x = tx;
            e.y = ty;
            e.state = "formation";
            e.outOfFormation = false;
          } else {
            e.x += ((tx - e.x) / dist) * enemySpeed;
            e.y += ((ty - e.y) / dist) * enemySpeed;
          }
          break;
        }
        case "formation": {
          const p = this.slotPos(e.home);
          e.x = p.x;
          e.y = p.y;
          break;
        }
      }
      face(e, px, py);
    }
    // Escorts move after their Owl, to fly beside it.
    for (const e of this.enemies) {
      const owl = e.escortOf;
      if (e.deadFrames > 0 || owl === null) continue;
      if (owl.state !== "diving") {
        this.release(e);
        continue;
      }
      const px = e.x;
      const py = e.y;
      e.x = owl.x + e.escortDx;
      e.y = owl.y;
      face(e, px, py);
      this.dropShot(e);
    }

    // A Challenging Stage never forms up or dives.
    if (this.challenge !== null) return;
    this.startBreathing();
    if (this.formationPhase !== "breathe" || this.respawn > 0) return;
    if (this.diveTimer > 0) this.diveTimer--;
    if (this.diveTimer > 0) return;
    // At the cap the timer waits at 0, and the dive starts once there is room.
    const room = d.maxDiving - this.enemies.filter(divingOnItsOwn).length;
    if (room <= 0) return;
    this.diveTimer = d.diveInterval;
    for (let n = 0; n < Math.min(d.diversPerDive, room); n++) this.startDive(d);
  }

  /** One step along the enemy's curve; at its end it heads for its slot. */
  private stepPath(e: Enemy): void {
    const path = e.path;
    if (path === null) throw new Error(`${e.state} enemy without a path`);
    e.t += e.tStep;
    const p = e.t >= 1 ? (path.at(-1)?.p3 ?? e) : pathFunc(path)(e.t);
    e.x = p.x;
    e.y = p.y;
    if (e.t < 1) return;
    e.path = null;
    e.shotsLeft = 0;
    if (e.kind === "morph" || e.wave !== null) {
      // A morph, or a Challenging Stage enemy, flies off for good, unscored.
      e.hp = 0;
      return;
    }
    if (e.beamTicks > 0) {
      e.state = "beaming";
      return;
    }
    e.state = "joining";
    if (e.y > fieldHeight) {
      // Off the bottom: come back in from above the slot.
      e.x = this.slotPos(e.home).x;
      e.y = -offscreenMargin;
    }
  }

  /** `e` sets off on its entry curve; some fire at the firefly on the way in (Galaga's). */
  private startEntry(e: Enemy, d: Difficulty): void {
    e.state = "entering";
    // A Challenging Stage never shoots.
    if (e.wave !== null) return;
    if (rng.float() >= d.entryShotChance) return;
    e.shotsLeft = 1 + rng.intn(d.entryShots);
    e.shotTimer = firstShotDelay;
  }

  /** An escort whose Owl is no longer diving flies back to its slot. */
  private release(e: Enemy): void {
    e.escortOf = null;
    e.escortDx = 0;
    if (e.state === "diving") e.state = "joining";
  }

  /** Picks an enemy in formation, Wasps most often, and sends it at the firefly. */
  private startDive(d: Difficulty): void {
    const candidates = this.enemies.filter((e) => e.state === "formation" && e.deadFrames === 0);
    const total = candidates.reduce((t, e) => t + diveWeight[e.kind], 0);
    if (total === 0) return;
    let pick = rng.intn(total);
    const e = candidates.find((c) => (pick -= diveWeight[c.kind]) < 0);
    if (e === undefined) return;
    this.dive(e, d);
  }

  /** Sends `e` at the firefly; an Owl takes up to 2 Wasps from the slots under it as escorts. */
  dive(e: Enemy, d: Difficulty = difficulty(this.stage)): void {
    const aim = Math.max(
      16,
      Math.min(fieldWidth - 16, this.player.x + rng.intn(2 * diveAimSpread + 1) - diveAimSpread),
    );
    const side = e.x < fieldWidth / 2 ? -1 : 1;
    const p0 = { x: e.x, y: e.y };
    const p1 = { x: e.x + side * 40, y: e.y - 30 };
    // The Owl sometimes stops low over the firefly to beam; otherwise each
    // kind flies its own dive shape.
    const beamDive = e.kind === "owl" && this.canBeam() && rng.float() < beamDiveChance;
    const path: Path = beamDive
      ? [{ p0, p1, p2: { x: aim, y: beamY - 60 }, p3: { x: aim, y: beamY } }]
      : divePath(e.kind, p0, p1, aim, side);
    // One trio at a time.
    const morphing =
      e.kind === "moth" &&
      this.stage >= morphFromStage &&
      !this.enemies.some((m) => m.kind === "morph") &&
      rng.intn(morphChance) === 0;
    if (morphing) {
      this.morph(e, path, d);
      return;
    }
    this.sendDiving(e, path, d, beamDive);
  }

  private sendDiving(e: Enemy, path: Path, d: Difficulty, beamDive = false): void {
    e.state = "diving";
    e.outOfFormation = true;
    play(sounds.dive);
    followPath(e, path, d.diveSpeed);
    e.beamTicks = beamDive ? beamTicks : 0;
    e.shotsLeft = beamDive ? 0 : d.shotsPerDive;
    e.shotTimer = firstShotDelay;
    e.escortsKilled = 0;
    if (e.kind === "owl") this.takeEscorts(e, d);
  }

  /** The (up to 2) Wasps nearest under the Owl, upper row first, fly either side of it. */
  private takeEscorts(owl: Enemy, d: Difficulty): void {
    const escorts = this.enemies
      .filter(
        (w) =>
          w.kind === "wasp" &&
          w.state === "formation" &&
          w.deadFrames === 0 &&
          Math.abs(w.home.x - owl.home.x) <= escortReach,
      )
      .toSorted((a, b) => a.row - b.row || Math.abs(a.home.x - owl.home.x) - Math.abs(b.home.x - owl.home.x))
      .slice(0, maxEscorts)
      .toSorted((a, b) => a.home.x - b.home.x);
    escorts.forEach((w, i) => {
      const left = escorts.length === maxEscorts ? i === 0 : w.home.x < owl.home.x;
      w.state = "diving";
      w.outOfFormation = true;
      w.path = null;
      w.escortOf = owl;
      w.escortDx = left ? -escortOffset : escortOffset;
      w.shotsLeft = d.escortShots;
      w.shotTimer = firstShotDelay;
    });
  }

  /** One tractor beam at a time, and none while a captive is held. */
  private canBeam(): boolean {
    return this.captive === null && this.enemies.every((e) => e.beamTicks === 0);
  }

  /**
   * A hovering Owl beams for `beamTicks`, capturing a firefly under it. Once
   * the beam is off and any captive is pulled up, it flies home.
   */
  private beam(e: Enemy): void {
    if (e.beamTicks === beamTicks) play(sounds.beam);
    const p = this.player;
    if (
      e.beamTicks > 0 &&
      this.respawn === 0 &&
      this.captive === null &&
      !this.dual &&
      Math.abs(p.x - e.x) < beamWidth / 2
    ) {
      this.capture(e);
    }
    if (e.beamTicks > 0) e.beamTicks--;
    const pulling = this.captive?.owl === e && this.captive.y > e.y - captiveOffset;
    if (e.beamTicks === 0 && !pulling) e.state = "joining";
  }

  /** The beam takes the firefly: a life gone, with no burst; it becomes the Owl's captive. */
  private capture(owl: Enemy): void {
    this.loseLife(sounds.capture);
    this.captured = true;
    this.captive = { owl, x: this.player.x, y: this.player.y, hostile: false };
  }

  /**
   * The captive rises up the beam to its Owl, then stays above it; it is lost
   * with the Owl. A hostile one dives at the firefly and is gone off the bottom.
   */
  private moveCaptive(): void {
    const c = this.captive;
    if (c === null) return;
    const owl = c.owl;
    if (owl === null && !c.hostile) {
      const tx = this.player.x + dualOffset;
      c.x += Math.sign(tx - c.x) * Math.min(dockSpeed, Math.abs(tx - c.x));
      c.y += Math.sign(playerY - c.y) * Math.min(dockSpeed, Math.abs(playerY - c.y));
      if (c.x === tx && c.y === playerY) {
        this.captive = null;
        this.dual = true;
        play(sounds.rescue);
      }
      return;
    }
    if (owl === null) {
      c.y += hostileSpeed;
      c.x += Math.sign(this.player.x - c.x) * Math.min(hostileSteer, Math.abs(this.player.x - c.x));
      if (c.y > fieldHeight + offscreenMargin) this.captive = null;
      return;
    }
    if (owl.hp === 0 || !this.enemies.includes(owl)) {
      this.captive = null;
      return;
    }
    const ty = owl.y - captiveOffset;
    if (owl.state === "beaming" && c.y > ty + captivePullSpeed) {
      c.y -= captivePullSpeed;
      c.x += Math.sign(owl.x - c.x) * Math.min(captivePullSpeed, Math.abs(owl.x - c.x));
      return;
    }
    c.x = owl.x;
    c.y = ty;
  }

  /** The Moth splits into a trio of morphs that fly its dive side by side. */
  private morph(moth: Enemy, path: Path, d: Difficulty): void {
    const trio = { kills: 0 };
    this.enemies = this.enemies.filter((e) => e !== moth);
    for (let i = 0; i < morphTrioSize; i++) {
      const k = i - (morphTrioSize - 1) / 2;
      const dx = k * morphSpacing;
      const m: Enemy = {
        ...moth,
        kind: "morph",
        hp: enemyHp.morph,
        x: moth.x + dx,
        trio,
        escortOf: null,
        escortDx: 0,
        escortsKilled: 0,
        beamTicks: 0,
      };
      this.sendDiving(m, shiftPath(path, dx), d);
      this.enemies.push(m);
    }
  }

  /** A diving or entering enemy above the firefly drops its shots, aimed down at it. */
  private dropShot(e: Enemy): void {
    if (e.shotsLeft === 0 || (e.state !== "diving" && e.state !== "entering")) return;
    if (e.shotTimer > 0) e.shotTimer--;
    if (e.shotTimer > 0 || e.y > playerY - shotCutoffMargin || this.respawn > 0) return;
    // A diver holds fire through its loop over the formation.
    if (e.state === "diving" && e.y < diveShotMinY) return;
    const ticksToPlayer = (playerY - e.y) / shotSpeed;
    const maxDrift = difficulty(this.stage).shotDrift;
    const drift = Math.max(-maxDrift, Math.min(maxDrift, (this.player.x - e.x) / ticksToPlayer));
    this.shots.push({ x: e.x, y: e.y + shotSpawnOffset, dx: drift, dy: shotSpeed });
    e.shotsLeft--;
    e.shotTimer = shotSpacing;
  }

  private moveShots(): void {
    for (const s of this.shots) {
      s.x += s.dx;
      s.y += s.dy;
    }
    this.shots = this.shots.filter((s) => s.y < fieldHeight + 8);
  }

  private hitEnemies(): void {
    this.sparks = this.sparks.filter((s) => {
      const c = this.captive;
      if (
        c !== null &&
        !this.docking(c) &&
        Math.abs(s.x - c.x) < captiveHalfSize &&
        Math.abs(s.y - c.y) < captiveHalfSize
      ) {
        this.shootCaptive(c);
        this.hits++;
        return false;
      }
      const e = this.enemies.find(
        (en) =>
          en.deadFrames === 0 &&
          en.state !== "waiting" &&
          Math.abs(s.x - en.x) < enemyHalfSize[en.kind] + 2 &&
          Math.abs(s.y - en.y) < enemyHalfSize[en.kind] + 4,
      );
      if (e === undefined) return true;
      this.hits++;
      e.hp--;
      if (e.hp > 0) play(sounds.owlHurt);
      else {
        this.shootDown(e);
        play(hitSound[e.kind]);
      }
      return false;
    });
  }

  /** A rescued captive on its way down to dock beside the firefly. */
  private docking(c: Captive): boolean {
    return c.owl === null && !c.hostile;
  }

  /** The captive is shot down for good, scoring more while its Owl is out of formation (or it is hostile). */
  private shootCaptive(c: Captive): void {
    this.captive = null;
    this.points += (c.owl?.outOfFormation ?? true) ? captivePoints.diving : captivePoints.formation;
    play(sounds.mothHit);
  }

  /**
   * A shot kills the enemy and scores it. An Owl shot out of formation frees
   * its captive, which docks beside the firefly; shot in formation, the
   * captive turns hostile.
   */
  private shootDown(e: Enemy): void {
    if (e.escortOf !== null) e.escortOf.escortsKilled++;
    const c = this.captive;
    if (c?.owl === e) {
      if (e.outOfFormation) {
        // Alive and in play, it flies down to dock; otherwise it is lost.
        if (this.respawn === 0 && !this.over) {
          c.owl = null;
        } else {
          this.captive = null;
        }
      } else {
        c.owl = null;
        c.hostile = true;
      }
    }
    this.destroy(e);
    if (e.wave !== null) {
      this.shootChallenger(e, e.wave);
      return;
    }
    const p = points(e.kind, e.outOfFormation, e.escortsKilled);
    this.points += p;
    if (e.escortsKilled > 0 && e.outOfFormation) this.bonuses.push({ points: p, x: e.x, y: e.y, ticks: bonusTicks });
    if (e.trio !== null && ++e.trio.kills === morphTrioSize) {
      this.points += morphBonus;
      this.bonuses.push({ points: morphBonus, x: e.x, y: e.y, ticks: bonusTicks });
    }
  }

  /** A Challenging Stage hit scores as a diving kill, and the last of a wave scores its wave bonus. */
  private shootChallenger(e: Enemy, wave: NonNullable<Enemy["wave"]>): void {
    this.points += points(e.kind, true);
    if (this.challenge !== null) {
      this.challenge.hits++;
      if (this.challenge.hits === rechargeHits && this.advantages.firecrackers > 0 && this.firecrackers === 0) {
        this.firecrackers = 1;
        play(sounds.extraLife);
      }
    }
    wave.stars ??= [];
    wave.stars.push({ x: e.x, y: e.y });
    if (++wave.kills < challengeWaveSize) return;
    this.perfectWave = true;
    this.constellation = wave.stars;
    this.glowTicks = 64;
    const bonus = waveBonus(this.stage);
    this.points += bonus;
    this.bonuses.push({ points: bonus, x: e.x, y: e.y, ticks: bonusTicks });
  }

  /** The last wave has gone: the tally shows the hits and pays their bonus, on a clear field. */
  private startTally(c: ChallengeState): void {
    c.tally = tallyTicks;
    this.points += tallyBonus(c.hits);
    this.sparks = [];
    this.shots = [];
    this.bonuses = [];
    this.awardExtraLives();
    play(sounds.stage);
  }

  /** A life, with the extra-life jingle, for each threshold the score has reached. */
  private awardExtraLives(): void {
    while (this.points >= this.nextLife) {
      this.lives++;
      this.nextLife = nextExtraLife(this.nextLife);
      play(sounds.extraLife);
    }
  }

  /** The enemy bursts and is gone, scoring nothing. */
  private destroy(e: Enemy): void {
    e.hp = 0;
    e.deadFrames = hitEffectTicks;
    for (const w of this.enemies) if (w.escortOf === e) this.release(w);
    if (e.escortOf !== null) e.escortOf = null;
  }

  private countDownBonuses(): void {
    for (const b of this.bonuses) b.ticks--;
    this.bonuses = this.bonuses.filter((b) => b.ticks > 0);
  }

  /** Each half is hit on its own: losing one half of a dual leaves the other, with no life lost. */
  private hitPlayer(): void {
    const y = this.player.y;
    for (const x of halves(this.player.x, this.dual)) {
      // Challenging Stage enemies fly past the firefly and never ram it.
      const body = this.enemies.find(
        (e) =>
          e.wave === null &&
          e.deadFrames === 0 &&
          e.state !== "waiting" &&
          Math.abs(e.x - x) < enemyHalfSize[e.kind] + 6 &&
          Math.abs(e.y - y) < enemyHalfSize[e.kind] + 6,
      );
      const c = this.captive;
      const rammed =
        c !== null && c.hostile && Math.abs(c.x - x) < captiveHalfSize && Math.abs(c.y - y) < captiveHalfSize;
      const shot = this.shots.find((s) => Math.abs(s.x - x) < 5 && Math.abs(s.y - y) < 7);
      if (body === undefined && !rammed && shot === undefined) continue;
      // A rammed enemy dies with the firefly but scores nothing.
      if (body !== undefined) this.destroy(body);
      if (rammed) this.captive = null;
      if (shot !== undefined) this.shots = this.shots.filter((s) => s !== shot);
      if (this.dual) {
        this.dual = false;
        this.player.x = this.player.x * 2 - x;
        play(sounds.lifeLost);
      } else {
        this.loseLife();
      }
      return;
    }
  }

  /**
   * A firecracker (#268) shoots down every enemy in the sky, scoring each as
   * a spark would, and clears their shots. One that would find the sky empty
   * stays unlit.
   */
  private setOffFirecracker(): void {
    if (this.firecrackers === 0 || this.challenge !== null) return;
    const inSky = this.enemies.filter((e) => e.deadFrames === 0 && e.state !== "waiting");
    if (inSky.length === 0) return;
    this.firecrackers--;
    for (const e of inSky) this.shootDown(e);
    this.shots = [];
    this.flashBang = flashBangTicks;
    play(sounds.owlKill);
  }

  /** The firefly is eaten or shot: one life gone, and the next after a pause. */
  loseLife(sound: typeof sounds.lifeLost = sounds.lifeLost): void {
    this.lives--;
    this.respawn = respawnTicks;
    play(sound);
  }

  private endHitEffects(): void {
    for (const e of this.enemies) if (e.deadFrames > 0) e.deadFrames--;
    this.enemies = this.enemies.filter((e) => e.hp > 0 || e.deadFrames > 0);
  }

  private countDownRespawn(): void {
    if (this.respawn === 0) return;
    // As in Galaga, the new firefly waits until every enemy flying in or diving is in its slot,
    // except that a stage still on its STAGE n intro has the firefly back before it flies in (a
    // stage cleared by the death opens a hit effect later, well inside respawnTicks), and a
    // Challenging Stage, whose enemies never take a slot, waits only for its divers.
    // Capped, so an enemy that never gets home cannot hold READY forever.
    const enemiesUnsettled =
      this.stageTick > stageIntroTicks && this.challenge === null && this.enemies.some(unsettled);
    if (this.respawn === 1 && this.lives > 0 && enemiesUnsettled && this.respawnHeld < respawnHoldTicks) {
      this.respawnHeld++;
      return;
    }
    if (--this.respawn > 0) return;
    this.respawnHeld = 0;
    if (this.lives === 0) {
      this.results = resultsTicks;
      return;
    }
    this.player = { ...playerStart };
    this.captured = false;
    // A fresh firefly starts with no enemy shot already falling on it.
    this.shots = [];
    this.fireDelay = 0;
  }

  scoreTo(score: number): void {
    this.points = score;
    this.nextLife = nextExtraLife(score - 1);
  }

  jumpTo(stage: number): void {
    this.stage = stage - 1;
    this.nextStage();
  }

  private nextStage(): void {
    this.stage++;
    this.stageTick = 0;
    this.glowTicks = 0;
    this.constellation = [];
    this.lastUpTap = -Infinity;
    const challenging = isChallengingStage(this.stage);
    this.challenge = challenging ? { hits: 0, tally: 0 } : null;
    this.enemies = challenging ? newChallengeEnemies(this.stage) : newStageEnemies();
    this.formationPhase = "sway";
    this.captive = null;
    this.shots = [];
    this.bonuses = [];
    this.diveTimer = difficulty(this.stage).diveInterval;
  }

  fixedViewportSize(): [number, number] {
    return [cabinetWidth, cabinetHeight];
  }

  /** A `FixedViewport`: `buffer` is 0; the 224x288 playfield fills the cabinet's screen. */
  draw(screen: Surface, _buffer: number): void {
    drawFirefly(screen, this);
  }

  gameOver(): boolean {
    return this.over;
  }

  score(): number {
    return this.points;
  }

  background(): Sprite {
    return imageFireflyBackground;
  }

  /** The banner drawn this tick, or null (`banner` in ./rules.ts). */
  banner(): Banner | null {
    const { stage, stageTick, respawn, lives } = this;
    return banner({ stage, stageTick, respawn, lives, challenging: this.challenge !== null });
  }

  snapshot(): FireflySnapshot {
    return {
      stage: this.stage,
      stageTick: this.stageTick,
      lives: this.lives,
      nextLife: this.nextLife,
      score: this.points,
      over: this.over,
      player: { x: this.player.x, y: this.player.y },
      respawn: this.respawn,
      fireDelay: this.fireDelay,
      sparks: this.sparks.map((s) => ({ x: s.x, y: s.y })),
      enemies: this.enemies.map((e) => ({
        kind: e.kind,
        row: e.row,
        col: e.col,
        state: e.state,
        x: e.x,
        y: e.y,
        dx: e.dx,
        dy: e.dy,
        hp: e.hp,
        deadFrames: e.deadFrames,
        outOfFormation: e.outOfFormation,
        escorting: e.escortOf !== null,
        escortsKilled: e.escortsKilled,
      })),
      shots: this.shots.map((s) => ({ x: s.x, y: s.y, dx: s.dx, dy: s.dy })),
      bonuses: this.bonuses.map((b) => ({ ...b })),
      diveTimer: this.diveTimer,
      sway: this.sway(),
      formationPhase: this.formationPhase,
      ...(this.captured ? { captured: true as const } : {}),
      ...(this.captive === null
        ? {}
        : {
            captive: {
              ...(this.captive.owl === null ? {} : { row: this.captive.owl.row, col: this.captive.owl.col }),
              x: this.captive.x,
              y: this.captive.y,
              hostile: this.captive.hostile,
            },
          }),
      ...(this.dual ? { dual: true as const } : {}),
      ...(this.advantages.firecrackers > 0 ? { firecrackers: this.firecrackers } : {}),
      ...(this.perfectWave ? { stamp: true } : {}),
      ...(this.glowTicks > 0 ? { glowTicks: this.glowTicks } : {}),
      shotsFired: this.shotsFired,
      hits: this.hits,
      ...(this.challenge === null ? {} : { challenge: { ...this.challenge } }),
      results: this.results,
      banner: this.banner(),
    };
  }
}

/** A new run chasing `highScore`, with the advantages of the player's prizes (none by default). */
export function newFireflySoftware(
  highScore = 0,
  advantages: Readonly<FireflyAdvantages> = noAdvantages,
): FireflySoftware {
  return new FireflySoftware(highScore, advantages);
}
