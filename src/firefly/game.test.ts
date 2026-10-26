import { afterEach, describe, expect, test } from "bun:test";
import { NO_INPUT, type Input } from "../engine/input.ts";
import { imageFireflyBackground } from "../engine/assets.ts";
import { addSoundListener, type SoundEvent } from "../engine/audio.ts";
import * as rng from "../engine/rng.ts";
import { Game } from "../game/game.ts";
import { noHighScores, ticketsFor } from "../arcade/wallet.ts";
import { defined } from "../engine/defined.testutil.ts";
import { fireflySnapshot } from "../game/snapshot.testutil.ts";
import { isFixedViewport } from "../game/software.ts";
import { angle, frameAngle, inFlight, radToDeg, type Enemy, type Vec } from "./entity.ts";
import { beamY, bonusTicks, entryOrigins, FireflySoftware, playerY } from "./game.ts";
import { newPathPatternFunc, pathLength, type Path } from "./pattern.ts";
import { minigame } from "../game/minigames.ts";
import { fireflyStartTune, tuneSeconds } from "../ui/sounds.ts";
import {
  beamTicks,
  beamWidth,
  captivePoints,
  difficulty,
  diveShotMinY,
  entryPairOffset,
  entryWaves,
  fieldWidth,
  enemyHp,
  fieldHeight,
  formation,
  hitEffectTicks,
  maxSparks,
  morphBonus,
  morphFromStage,
  points,
  respawnTicks,
  respawnHoldTicks,
  playerBannerTicks,
  readyTicks,
  stageBannerTicks,
  resultsTicks,
  resultsSkipTicks,
  challengeTotal,
  challengeWaveSize,
  challengeWaves,
  enemyHalfSize,
  perfectBonus,
  tallyTicks,
  waveBonus,
  shotCutoffMargin,
  shotSpawnOffset,
  sparkSpeed,
  stageIntroTicks,
  startLives,
  swayOffset,
  breathePeriod,
  type EnemyKind,
} from "./rules.ts";

/** Puts an Owl on a degenerate dive path that stays at (x, y), with one hit point. */
function divingAt(e: Enemy, x: number, y: number): void {
  const p = { x, y };
  e.state = "diving";
  e.outOfFormation = true;
  e.path = [{ p0: p, p1: p, p2: p, p3: p }];
  e.tStep = 0.001;
  e.hp = 1;
}

describe("angle", () => {
  const tests = [
    { direction: { x: 0, y: 0 }, angle: 0 },
    { direction: { x: 0, y: -1 }, angle: 0 },
    { direction: { x: 1, y: -1 }, angle: 45 },
    { direction: { x: 1, y: 0 }, angle: 90 },
    { direction: { x: 1, y: 1 }, angle: 135 },
    { direction: { x: 0, y: 1 }, angle: 180 },
    { direction: { x: -1, y: 1 }, angle: 225 },
    { direction: { x: -1, y: 0 }, angle: 270 },
    { direction: { x: -1, y: -1 }, angle: 315 },
  ];
  for (const t of tests) {
    test(`(${t.direction.x}, ${t.direction.y}) → ${t.angle}`, () => {
      expect(angle(t.direction)).toBe(t.angle);
    });
  }

  test("radToDeg is 180/π", () => {
    expect(radToDeg).toBe(180 / Math.PI);
  });
});

describe("frameAngle", () => {
  const tests = [
    { angle: 0, row: 0, col: 0 },
    { angle: 15, row: 0, col: 1 },
    { angle: 75, row: 0, col: 5 },
    { angle: 90, row: 1, col: 0 },
    { angle: 180, row: 2, col: 0 },
    { angle: 270, row: 3, col: 0 },
  ];
  for (const t of tests) {
    test(`${t.angle}° → row ${t.row}, col ${t.col}`, () => {
      expect(frameAngle(t.angle)).toEqual([t.row, t.col]);
    });
  }
});

const held = (i: Partial<Input> = {}): Input => ({ ...NO_INPUT, ...i });

function run(f: FireflySoftware, ticks: number, i: Partial<Input> = {}): void {
  for (let t = 0; t < ticks; t++) f.update(held(i));
}

function recordSounds(): { events: SoundEvent[]; stop: () => void } {
  const events: SoundEvent[] = [];
  const stop = addSoundListener((e) => {
    events.push(e);
  });
  return { events, stop };
}

/** A software past its intro with only `enemy` left on the field, frozen in place. */
function withOnly(kind: EnemyKind, at: { x: number; y: number }): { f: FireflySoftware; e: Enemy } {
  const f = new FireflySoftware();
  f.stageTick = stageIntroTicks + 1;
  const e = f.enemies.find((en) => en.kind === kind);
  if (e === undefined) throw new Error(`no ${kind}`);
  // "joining" with its slot where it stands: it stays put.
  e.state = "joining";
  e.x = at.x;
  e.y = at.y;
  e.home = { x: at.x - swayOffset(f.ticks + 1), y: at.y };
  f.enemies = [e];
  return { f, e };
}

/** A spark that reaches (x, y) on the next tick. */
function sparkAt(f: FireflySoftware, x: number, y: number): void {
  f.sparks.push({ x, y: y + sparkSpeed });
}

describe("a new run", () => {
  test("is Firefly on the night sky: stage 1, 3 lives, no score, not over", () => {
    const f = minigame("firefly").create({ highScore: 0, prizes: [] });
    expect(f.name).toBe("firefly");
    expect(f.background()).toBe(imageFireflyBackground);
    expect(f.gameOver()).toBe(false);
    expect(f.score()).toBe(0);
    const s = fireflySnapshot(f.snapshot());
    expect([s.stage, s.lives, s.score, s.over]).toEqual([1, startLives, 0, false]);
    expect(s.player).toEqual({ x: 112, y: playerY });
  });

  test("is a FixedViewport the size of the cabinet", () => {
    const f = minigame("firefly").create({ highScore: 0, prizes: [] });
    expect(isFixedViewport(f)).toBe(true);
    if (isFixedViewport(f)) expect(f.fixedViewportSize()).toEqual([240, 304]);
  });
});

describe("respawn", () => {
  test("no dive starts during a respawn, a diver goes home first, and READY shows in the last window", () => {
    rng.seed(1);
    const f = new FireflySoftware();
    run(f, stageIntroTicks + 1);
    let t = 0;
    while (f.formationPhase !== "breathe" && t++ < 5000) f.update(NO_INPUT);
    const diver = defined(f.enemies.find((e) => e.state === "formation"));
    // Far below its slot on the way home: still out when the burst ends.
    diver.state = "joining";
    diver.y = diver.home.y + 600;
    f.lives = startLives;
    f.respawn = 0;
    f.loseLife();
    const others = f.enemies.filter((e) => e !== diver);
    let sawReady = false;
    let sawBurstBanner = false;
    let waited = false;
    while (f.respawn > 0) {
      const s = fireflySnapshot(f.snapshot());
      if (f.respawn > readyTicks && s.banner !== null) sawBurstBanner = true;
      if (s.banner?.kind === "ready") sawReady = true;
      if (f.respawn === 1 && inFlight(diver)) waited = true;
      f.update(NO_INPUT);
      expect(others.every((e) => e.state === "formation")).toBe(true);
    }
    expect(sawReady).toBe(true);
    expect(waited).toBe(true);
    expect(sawBurstBanner).toBe(false);
    expect(inFlight(diver)).toBe(false);
  });

  test("a life lost while a stage flies in comes back only once every enemy has arrived", () => {
    rng.seed(1);
    const f = new FireflySoftware();
    f.stage = 2;
    run(f, stageIntroTicks + 1);
    const arriving = (): boolean =>
      f.enemies.some((e) => e.deadFrames === 0 && e.hp > 0 && (e.state === "waiting" || e.state === "entering"));
    expect(arriving()).toBe(true);
    f.loseLife();
    let t = 0;
    while (f.respawn > 0 && t++ < respawnTicks + respawnHoldTicks) {
      f.update(NO_INPUT);
      if (f.respawn > 0) continue;
      expect(arriving()).toBe(false);
    }
    expect(t).toBeGreaterThan(respawnTicks);
    expect(t).toBeLessThan(respawnTicks + respawnHoldTicks);
  });

  test("a life lost on a Challenging Stage is not held for its fly-through", () => {
    const f = new FireflySoftware();
    f.stage = 2;
    f.enemies = [];
    f.update(NO_INPUT);
    expect(f.challenge).not.toBeNull();
    run(f, stageIntroTicks + 1);
    f.loseLife();
    run(f, respawnTicks);
    expect(f.respawn).toBe(0);
  });

  test("an enemy that never gets home holds READY only for respawnHoldTicks", () => {
    rng.seed(1);
    const f = new FireflySoftware();
    run(f, stageIntroTicks + 1);
    const stuck = defined(f.enemies[0]);
    divingAt(stuck, 10, 10);
    stuck.tStep = 0;
    f.lives = startLives;
    f.loseLife();
    run(f, respawnTicks - 1 + respawnHoldTicks);
    expect(inFlight(stuck)).toBe(true);
    expect([f.respawn, fireflySnapshot(f.snapshot()).banner]).toEqual([1, { kind: "ready" }]);
    run(f, 1);
    expect([f.respawn, fireflySnapshot(f.snapshot()).banner, inFlight(stuck)]).toEqual([0, null, true]);
    expect(f.player).toEqual({ x: 112, y: playerY });
  });
});

describe("stage start", () => {
  test("ticks once per stage badge as each is added", () => {
    const f = new FireflySoftware();
    f.stage = 27; // 20, 5, 1, 1
    const rec = recordSounds();
    run(f, stageIntroTicks);
    rec.stop();
    expect(rec.events.filter((e) => e === "play:badgeTick").length).toBe(4);
  });

  test("a new run opens on the start theme, not the stage fanfare", () => {
    const f = new FireflySoftware();
    const rec = recordSounds();
    f.update(NO_INPUT);
    rec.stop();
    expect(rec.events).toEqual(["rewind:fireflyStart", "play:fireflyStart", "rewind:badgeTick", "play:badgeTick"]);
  });

  test("the start theme ends within the intro, and the firefly is held until it does", () => {
    expect(tuneSeconds(fireflyStartTune) * 60).toBeLessThanOrEqual(stageIntroTicks);
    const f = new FireflySoftware();
    run(f, stageIntroTicks, { left: true, space: true });
    expect(f.player.x).toBe(112);
    expect(f.sparks).toEqual([]);
    run(f, 1, { left: true });
    expect(f.player.x).toBeLessThan(112);
  });

  test("tick 1 of a run shows PLAYER 1, and the firefly cannot fire until READY has gone", () => {
    const f = new FireflySoftware();
    f.update(NO_INPUT);
    expect(fireflySnapshot(f.snapshot()).banner).toEqual({ kind: "player" });
    run(f, playerBannerTicks);
    expect(fireflySnapshot(f.snapshot()).banner).toEqual({ kind: "stage", stage: 1 });
    run(f, stageBannerTicks);
    expect(fireflySnapshot(f.snapshot()).banner).toEqual({ kind: "ready" });
    run(f, stageIntroTicks - 1 - playerBannerTicks - stageBannerTicks, { space: true });
    expect(fireflySnapshot(f.snapshot()).banner).toEqual({ kind: "ready" });
    expect(f.sparks).toEqual([]);
    run(f, 1, { space: true });
    expect(fireflySnapshot(f.snapshot()).banner).toBeNull();
    expect(f.sparks.length).toBe(1);
  });

  test("later stages play the stage fanfare, and the firefly moves during their intro", () => {
    const f = new FireflySoftware();
    f.jumpTo(2);
    const rec = recordSounds();
    f.update(held({ left: true }));
    rec.stop();
    expect(rec.events).toEqual(["rewind:stage", "play:stage", "rewind:badgeTick", "play:badgeTick"]);
    expect(f.player.x).toBeLessThan(112);
  });

  test("the enemies wait out the STAGE n text before flying in", () => {
    const f = new FireflySoftware();
    f.update(NO_INPUT);
    run(f, stageIntroTicks - 2);
    expect(f.enemies.every((e) => e.state === "waiting")).toBe(true);
    run(f, 2);
    expect(f.enemies.filter((e) => e.state === "entering").length).toBeGreaterThan(0);
  });

  test("every enemy flies in to its own slot in the swaying formation", () => {
    rng.seed(1);
    const f = new FireflySoftware();
    let t = 0;
    while (!f.enemies.every((e) => e.state === "formation") && t++ < 2000) f.update(NO_INPUT);
    expect(t).toBeLessThan(2000);
    const sway = swayOffset(f.ticks);
    expect(f.enemies.map((e) => [e.kind, e.x - sway, e.y])).toEqual(formation().map((s) => [s.kind, s.x, s.y]));
  });
});

/** A shot as it left its enemy: where it is, the firefly's x and the respawn count then. */
interface FiredShot {
  x: number;
  y: number;
  dx: number;
  dy: number;
  px: number;
  respawn: number;
}

/** Runs stage `stage`'s fly-in to the end, holding still; returns each new shot as fired, with the firefly's x then. */
function flyIn(seed: number, stage = 1, onTick?: (f: FireflySoftware) => void): FiredShot[] {
  rng.seed(seed);
  const f = new FireflySoftware();
  if (stage > 1) f.jumpTo(stage);
  const seen = new Set<object>();
  const fired: FiredShot[] = [];
  let t = 0;
  while (f.formationPhase !== "breathe" && t++ < 3000) {
    onTick?.(f);
    const respawn = f.respawn;
    f.update(NO_INPUT);
    for (const s of f.shots) {
      if (seen.has(s)) continue;
      seen.add(s);
      fired.push({ ...s, px: f.player.x, respawn });
    }
  }
  expect(f.enemies.some((e) => e.state === "diving")).toBe(false);
  return fired;
}

describe("entry shots", () => {
  test("with a fixed seed, an entering enemy fires down at the firefly from above the cut-off", () => {
    const fired = flyIn(3, 3);
    expect(fired.length).toBeGreaterThan(0);
    for (const s of fired) {
      expect(s.dy).toBeGreaterThan(0);
      expect(s.y - shotSpawnOffset - s.dy).toBeLessThanOrEqual(playerY - shotCutoffMargin);
      expect(Math.sign(s.dx)).toBe(Math.sign(s.px - (s.x - s.dx)));
      expect(Math.abs(s.dx)).toBeLessThanOrEqual(difficulty(3).shotDrift);
    }
  });

  test("stage 1's fly-in never fires; stage 2's fires on some seeds", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].flatMap((seed) => flyIn(seed))).toEqual([]);
    expect([1, 2, 3, 4, 5, 6, 7, 8].some((seed) => flyIn(seed, 2).length > 0)).toBe(true);
  });

  test("no entry shot is fired while the firefly respawns", () => {
    const fired = flyIn(3, 3, (f) => {
      f.respawn = respawnTicks;
    });
    expect(fired.filter((s) => s.respawn > 0)).toEqual([]);
  });
});

describe("breathing", () => {
  test("once every enemy is in formation, the edges move in and out about a fixed centre", () => {
    rng.seed(1);
    const f = new FireflySoftware();
    let t = 0;
    while (f.formationPhase !== "breathe" && t++ < 2000) f.update(NO_INPUT);
    expect(t).toBeLessThan(2000);
    expect(f.enemies.every((e) => e.state === "formation")).toBe(true);
    const edge = f.enemies.find((e) => e.row === 4 && e.col === 0);
    if (edge === undefined) throw new Error("no edge moth");
    const meanX = (): number => f.enemies.reduce((sum, e) => sum + e.x, 0) / f.enemies.length;
    const [x0, mean0] = [edge.x, meanX()];
    run(f, breathePeriod / 2);
    expect(f.enemies.every((e) => e.state === "formation")).toBe(true);
    expect(edge.x).toBeLessThan(x0);
    expect(meanX()).toBe(mean0);
  });
});

describe("jumpTo", () => {
  test("starts stage n afresh: STAGE n text, a full formation, no shots, that stage's dive timer", () => {
    const f = new FireflySoftware();
    run(f, stageIntroTicks + 200, { space: true });
    f.jumpTo(8);
    expect(f.stage).toBe(8);
    expect(f.stageTick).toBe(0);
    expect(f.shots).toEqual([]);
    expect(f.enemies.length).toBe(formation().length);
    expect(f.enemies.every((e) => e.state === "waiting")).toBe(true);
    expect(f.diveTimer).toBe(difficulty(8).diveInterval);
  });
});

/** A fresh software with every enemy settled in formation and a dive due next tick. */
function settled(): FireflySoftware {
  const f = new FireflySoftware();
  f.stageTick = stageIntroTicks + 1;
  for (const e of f.enemies) {
    e.state = "formation";
    e.path = null;
  }
  f.formationPhase = "breathe";
  f.diveTimer = 1;
  return f;
}

/** The curve step of the first diver on `stage`, from the same seed and formation. */
function diveStep(stage: number): number {
  rng.seed(9);
  const f = settled();
  f.stage = stage;
  f.update(NO_INPUT);
  const diver = f.enemies.find((e) => e.state === "diving");
  if (diver === undefined) throw new Error("no dive started");
  return diver.tStep;
}

describe("dives", () => {
  test("once every enemy is in, they break off and dive, Wasps most often", () => {
    rng.seed(7);
    const counts: Record<EnemyKind, number> = { moth: 0, wasp: 0, owl: 0, morph: 0 };
    for (let i = 0; i < 300; i++) {
      const f = settled();
      f.update(NO_INPUT);
      const diver = f.enemies.find((e) => e.state === "diving");
      if (diver === undefined) throw new Error("no dive started");
      counts[diver.kind]++;
    }
    expect(counts.wasp).toBeGreaterThan(counts.moth);
    expect(counts.wasp).toBeGreaterThan(counts.owl);
  });

  test("divers drop shots aimed down at the firefly, then rejoin the formation", () => {
    rng.seed(3);
    const f = settled();
    f.update(NO_INPUT);
    const diver = f.enemies.find((e) => e.state === "diving");
    if (diver === undefined) throw new Error("no dive started");
    f.diveTimer = 1_000_000;
    let shots = 0;
    for (let t = 0; t < 600 && diver.state !== "formation"; t++) {
      f.update(NO_INPUT);
      shots = Math.max(shots, f.shots.length);
      if (f.respawn > 0) break;
    }
    expect(shots).toBeGreaterThan(0);
    expect(f.shots.every((s) => s.dy > 0)).toBe(true);
  });

  test("each dive sends as many enemies as the stage says, together", () => {
    rng.seed(5);
    for (const stage of [1, 2, 3]) {
      const f = settled();
      f.stage = stage;
      f.update(NO_INPUT);
      const divers = f.enemies.filter((e) => e.state === "diving" && e.escortOf === null);
      expect(divers.length).toBe(difficulty(stage).diversPerDive);
      expect(f.diveTimer).toBe(difficulty(stage).diveInterval);
    }
  });

  test("on later stages a diver flies its dive faster", () => {
    expect(diveStep(10) / diveStep(5)).toBeCloseTo(difficulty(10).diveSpeed / difficulty(5).diveSpeed);
  });

  test("a dive still fires its full shotsPerDive after entry shots were added", () => {
    const f = settled();
    f.stage = 6;
    f.diveTimer = 1_000_000;
    const e = f.enemies[0];
    if (e === undefined) throw new Error("no enemy");
    divingAt(e, 20, diveShotMinY + 20);
    e.shotsLeft = difficulty(6).shotsPerDive;
    e.shotTimer = 1;
    let fired = 0;
    const seen = new Set<object>();
    for (let i = 0; i < 400; i++) {
      f.update(NO_INPUT);
      for (const s of f.shots) {
        if (seen.has(s)) continue;
        seen.add(s);
        fired++;
      }
    }
    expect(fired).toBe(difficulty(6).shotsPerDive);
  });

  test("on later stages a shot drifts further sideways at the firefly", () => {
    for (const stage of [5, 10]) {
      const f = settled();
      f.stage = stage;
      f.diveTimer = 1_000_000;
      const e = f.enemies[0];
      if (e === undefined) throw new Error("no enemy");
      divingAt(e, 20, diveShotMinY + 20);
      e.shotsLeft = 1;
      e.shotTimer = 1;
      f.player.x = 200;
      f.update(NO_INPUT);
      expect(f.shots.map((s) => s.dx)).toEqual([difficulty(stage).shotDrift]);
    }
  });
});

/** Enemy shots per second over `seconds` of stage `stage`, the firefly sitting still and never firing or dying. */
function shotsPerSecond(stage: number, seed: number, seconds = 60): number {
  rng.seed(seed);
  const f = new FireflySoftware();
  if (stage > 1) f.jumpTo(stage);
  const seen = new Set<object>();
  const ticks = seconds * 60;
  for (let t = 0; t < ticks; t++) {
    f.lives = 99;
    f.update(NO_INPUT);
    for (const s of f.shots) seen.add(s);
  }
  return seen.size / seconds;
}

/** `shotsPerSecond` averaged over seeds 1-3. */
function shotRate(stage: number): number {
  return [1, 2, 3].reduce((t, seed) => t + shotsPerSecond(stage, seed), 0) / 3;
}

describe("how much the enemies shoot", () => {
  test("no dive starts while maxDiving enemies are out, and the timer waits for room", () => {
    rng.seed(4);
    const f = settled();
    const cap = difficulty(1).maxDiving;
    const out = f.enemies.filter((e) => e.kind === "wasp").slice(0, cap);
    for (const e of out) divingAt(e, 20, 20);
    f.update(NO_INPUT);
    expect(f.enemies.filter((e) => e.state === "diving").length).toBe(cap);
    expect(f.diveTimer).toBe(0);
    for (const e of out) e.state = "joining";
    f.update(NO_INPUT);
    expect(f.enemies.filter((e) => e.state === "diving" && e.escortOf === null).length).toBe(1);
    expect(f.diveTimer).toBe(difficulty(1).diveInterval);
  });

  test("escorts hold fire before stage 8, then drop escortShots each", () => {
    for (const stage of [7, 8]) {
      const f = inFormation();
      f.stage = stage;
      const owl = owlAt(f, 1);
      f.dive(owl);
      const escorts = f.enemies.filter((e) => e.escortOf === owl);
      expect(escorts.length).toBe(2);
      expect(escorts.map((e) => e.shotsLeft)).toEqual([difficulty(stage).escortShots, difficulty(stage).escortShots]);
    }
    expect(difficulty(7).escortShots).toBe(0);
    expect(difficulty(8).escortShots).toBe(1);
  });

  test("a diver holds its shot until it is below diveShotMinY", () => {
    const f = settled();
    f.diveTimer = 1_000_000;
    const e = defined(f.enemies[0]);
    divingAt(e, 100, diveShotMinY - 10);
    e.shotsLeft = 1;
    e.shotTimer = 1;
    run(f, 5);
    expect(f.shots).toEqual([]);
    divingAt(e, 100, diveShotMinY);
    f.update(NO_INPUT);
    expect(f.shots.length).toBe(1);
  });

  test("stage 1 fires well under a shot a second, and the rate rises gradually", () => {
    const rates = [1, 2, 4, 5, 6, 8, 10].map((stage) => shotRate(stage));
    expect(defined(rates[0])).toBeLessThan(0.5);
    expect(defined(rates[0])).toBeGreaterThan(0);
    for (let i = 1; i < rates.length; i++) {
      expect(defined(rates[i])).toBeGreaterThanOrEqual(defined(rates[i - 1]) * 0.9);
      expect(defined(rates[i])).toBeLessThan(defined(rates[i - 1]) * 2);
    }
    expect(defined(rates.at(-1))).toBeLessThan(4);
  });
});

/** The Owl in column `col` of a settled formation. */
function owlAt(f: FireflySoftware, col: number): Enemy {
  const owl = f.enemies.find((e) => e.kind === "owl" && e.col === col);
  if (owl === undefined) throw new Error(`no owl in column ${col}`);
  return owl;
}

/** `settled()`, a tick on: everyone stands in their slot, and no dive is due. */
function inFormation(): FireflySoftware {
  rng.seed(1);
  const f = settled();
  f.diveTimer = 1_000_000;
  f.update(NO_INPUT);
  return f;
}

describe("Owl escorts", () => {
  test("a diving Owl takes the 2 Wasps from the slots under it, flying either side of it", () => {
    const f = inFormation();
    const owl = owlAt(f, 1);
    f.dive(owl);
    const escorts = f.enemies.filter((e) => e.state === "diving" && e !== owl);
    expect(escorts.length).toBe(2);
    expect(escorts.every((e) => e.kind === "wasp" && e.escortOf === owl && e.outOfFormation)).toBe(true);
    expect(escorts.every((e) => Math.abs(e.home.x - owl.home.x) <= 16)).toBe(true);
    for (let t = 0; t < 60; t++) {
      f.update(NO_INPUT);
      for (const e of escorts) {
        expect(e.state).toBe("diving");
        expect(Math.abs(e.x - owl.x)).toBeLessThanOrEqual(16);
        expect(e.y).toBe(owl.y);
      }
    }
    expect(escorts.map((e) => Math.sign(e.x - owl.x)).toSorted((a, b) => a - b)).toEqual([-1, 1]);
  });

  test("with no Wasps under it, an Owl dives alone", () => {
    const f = inFormation();
    const owl = owlAt(f, 1);
    f.enemies = f.enemies.filter((e) => e.kind !== "wasp" || Math.abs(e.home.x - owl.home.x) > 16);
    f.dive(owl);
    expect(f.enemies.filter((e) => e.state === "diving")).toEqual([owl]);
  });

  test("escorts go their own way once the Owl's swoop ends or it is shot", () => {
    const f = inFormation();
    const owl = owlAt(f, 2);
    f.dive(owl);
    const escorts = f.enemies.filter((e) => e.escortOf === owl);
    owl.hp = 1;
    sparkAt(f, owl.x, owl.y);
    f.update(NO_INPUT);
    expect(owl.deadFrames).toBeGreaterThan(0);
    expect(escorts.every((e) => e.escortOf === null && e.state === "joining")).toBe(true);

    const g = inFormation();
    const lead = owlAt(g, 1);
    g.dive(lead);
    const wings = g.enemies.filter((e) => e.escortOf === lead);
    for (let t = 0; t < 600 && lead.state === "diving"; t++) g.update(NO_INPUT);
    expect(["joining", "beaming"]).toContain(lead.state);
    g.update(NO_INPUT);
    expect(wings.every((e) => e.escortOf === null && e.state !== "diving")).toBe(true);
  });
});

/** A settled field with one Owl diving at (100, 100) and its 2 escorts beside it, frozen there. */
function escortedOwl(): { f: FireflySoftware; owl: Enemy; escorts: Enemy[] } {
  const f = inFormation();
  const owl = owlAt(f, 1);
  f.dive(owl);
  divingAt(owl, 100, 100);
  const escorts = f.enemies.filter((e) => e.escortOf === owl);
  f.update(NO_INPUT);
  f.sparks = [];
  return { f, owl, escorts };
}

describe("escort-kill bonus", () => {
  test("shooting both escorts and then the Owl scores 160 + 160 + 1600, with the bonus shown", () => {
    const { f, owl, escorts } = escortedOwl();
    for (const e of escorts) {
      sparkAt(f, e.x, e.y);
      f.update(NO_INPUT);
    }
    expect(f.score()).toBe(2 * points("wasp", true));
    sparkAt(f, owl.x, owl.y);
    f.update(NO_INPUT);
    expect(f.score()).toBe(2 * points("wasp", true) + 1600);
    expect(f.bonuses.map((b) => [b.points, b.x, b.y])).toEqual([[1600, owl.x, owl.y]]);
  });

  test("shooting the Owl first scores 400, then its escorts 160 each", () => {
    const { f, owl, escorts } = escortedOwl();
    sparkAt(f, owl.x, owl.y);
    f.update(NO_INPUT);
    expect(f.score()).toBe(400);
    expect(f.bonuses).toEqual([]);
    for (const e of escorts) {
      sparkAt(f, e.x, e.y);
      f.update(NO_INPUT);
    }
    expect(f.score()).toBe(400 + 160 + 160);
  });

  test("the bonus number shows for a while, then goes", () => {
    const { f, owl, escorts } = escortedOwl();
    const [escort] = escorts;
    if (escort === undefined) throw new Error("no escort");
    sparkAt(f, escort.x, escort.y);
    f.update(NO_INPUT);
    sparkAt(f, owl.x, owl.y);
    f.update(NO_INPUT);
    expect(f.bonuses.map((b) => b.points)).toEqual([800]);
    run(f, bonusTicks);
    expect(f.bonuses).toEqual([]);
  });
});

/** A settled stage `stage` with only Moths left, a dive due next tick; tries seeds until `want` (or 200 tries). */
function mothDives(stage: number, want: (f: FireflySoftware) => boolean): FireflySoftware | null {
  for (let i = 0; i < 200; i++) {
    rng.seed(100 + i);
    const f = settled();
    f.stage = stage;
    f.enemies = f.enemies.filter((e) => e.kind === "moth");
    f.update(NO_INPUT);
    if (want(f)) return f;
  }
  return null;
}

const morphs = (f: FireflySoftware): Enemy[] => f.enemies.filter((e) => e.kind === "morph");

describe("morphs", () => {
  test(`from stage ${morphFromStage} a diving Moth can split into 3 morphs that dive together`, () => {
    const mothCount = formation().filter((s) => s.kind === "moth").length;
    const f = mothDives(morphFromStage, (g) => morphs(g).length > 0);
    if (f === null) throw new Error("no morph in 200 dives");
    expect(morphs(f).length).toBe(3);
    expect(morphs(f).every((e) => e.state === "diving")).toBe(true);
    expect(f.enemies.filter((e) => e.kind === "moth").length).toBe(mothCount - 1);
  });

  test(`no Moth morphs before stage ${morphFromStage}`, () => {
    expect(mothDives(morphFromStage - 1, (g) => morphs(g).length > 0)).toBeNull();
  });

  test("shooting all 3 morphs pays the bonus on top of their points", () => {
    const f = mothDives(morphFromStage, (g) => morphs(g).length > 0);
    if (f === null) throw new Error("no morph");
    f.diveTimer = 1_000_000;
    const trio = morphs(f);
    for (const m of trio) divingAt(m, m.x, m.y);
    f.enemies = trio;
    let expected = 0;
    for (const m of trio) {
      sparkAt(f, m.x, m.y);
      f.update(NO_INPUT);
      f.sparks = [];
      expected += points("morph", true);
    }
    expect(trio.every((m) => m.hp === 0)).toBe(true);
    expect(f.points).toBe(expected + morphBonus);
    expect(f.bonuses.map((b) => b.points)).toEqual([morphBonus]);
  });

  test("shooting only 2 of the 3 pays no bonus", () => {
    const f = mothDives(morphFromStage, (g) => morphs(g).length > 0);
    if (f === null) throw new Error("no morph");
    f.diveTimer = 1_000_000;
    const trio = morphs(f);
    for (const m of trio) divingAt(m, m.x, m.y);
    f.enemies = trio;
    for (const m of trio.slice(0, 2)) {
      sparkAt(f, m.x, m.y);
      f.update(NO_INPUT);
      f.sparks = [];
    }
    expect(f.points).toBe(2 * points("morph", true));
  });

  test("a morph that flies off the bottom is gone for the stage", () => {
    const f = mothDives(morphFromStage, (g) => morphs(g).length > 0);
    if (f === null) throw new Error("no morph");
    f.diveTimer = 1_000_000;
    f.lives = 99;
    for (let t = 0; t < 2000 && morphs(f).length > 0; t++) f.update(NO_INPUT);
    expect(morphs(f).length).toBe(0);
    expect(f.enemies.every((e) => e.kind === "moth")).toBe(true);
  });
});

describe("sparks", () => {
  test("Space fires a spark that flies up, with never more than 2 on the screen", () => {
    const f = new FireflySoftware();
    run(f, stageIntroTicks);
    const rec = recordSounds();
    f.update(held({ space: true }));
    rec.stop();
    expect(rec.events).toContain("play:spark");
    expect(f.sparks).toEqual([{ x: 112, y: playerY - 10 - sparkSpeed }]);
    let most = 0;
    for (let t = 0; t < 200; t++) {
      f.update(held({ space: true }));
      most = Math.max(most, f.sparks.length);
    }
    expect(most).toBe(maxSparks);
  });

  test("the firefly moves left and right only, kept on the screen", () => {
    const f = new FireflySoftware();
    run(f, stageIntroTicks);
    run(f, 10, { left: true });
    expect(f.player).toEqual({ x: 92, y: playerY });
    run(f, 10, { up: true });
    expect(f.player).toEqual({ x: 92, y: playerY });
    run(f, 200, { right: true });
    expect(f.player.x).toBe(216);
  });
});

/** Kills a lone moth in formation with the score at `score` beforehand; returns lives gained and sounds. */
function killAt(f: FireflySoftware, score: number): { gained: number; sounds: SoundEvent[] } {
  const e = f.enemies[0];
  if (e === undefined) throw new Error("no enemy");
  e.hp = 1;
  e.deadFrames = 0;
  e.outOfFormation = false;
  sparkAt(f, e.x, e.y);
  f.points = score;
  const before = f.lives;
  const rec = recordSounds();
  f.update(NO_INPUT);
  rec.stop();
  return { gained: f.lives - before, sounds: rec.events };
}

describe("extra lives", () => {
  test("scoreTo sets the score, and the next tick pays any extra life it reaches", () => {
    const { f } = withOnly("moth", { x: 100, y: 100 });
    f.scoreTo(20_000);
    expect([f.score(), f.lives]).toEqual([20_000, startLives]);
    f.update(NO_INPUT);
    expect(f.lives).toBe(startLives + 1);
    f.scoreTo(19_990);
    f.scoreTo(20_000);
    f.update(NO_INPUT);
    expect(f.lives).toBe(startLives + 2);
  });

  const moth = points("moth", false);

  test("crossing 20,000, 70,000 and 140,000 each adds one life with the extra-life jingle", () => {
    const { f } = withOnly("moth", { x: 100, y: 100 });
    for (const t of [20_000, 70_000, 140_000]) {
      const below = killAt(f, t - moth - 10);
      expect(below.gained).toBe(0);
      expect(below.sounds).not.toContain("play:extraLife");
      const across = killAt(f, t - 10);
      expect(across.gained).toBe(1);
      expect(across.sounds).toContain("play:extraLife");
      expect(killAt(f, t + 10).gained).toBe(0);
    }
  });

  test("one jump across two thresholds pays two lives, once", () => {
    const { f } = withOnly("moth", { x: 100, y: 100 });
    f.points = 19_990;
    f.update(NO_INPUT);
    expect(f.lives).toBe(startLives);
    f.points = 75_000;
    f.update(NO_INPUT);
    expect(f.lives).toBe(startLives + 2);
    expect(f.snapshot().nextLife).toBe(140_000);
    f.update(NO_INPUT);
    expect(f.lives).toBe(startLives + 2);
  });
});

describe("hits", () => {
  for (const kind of ["moth", "wasp"] as const) {
    test(`one spark kills a ${kind}`, () => {
      const { f, e } = withOnly(kind, { x: 100, y: 100 });
      sparkAt(f, 100, 100);
      const rec = recordSounds();
      f.update(NO_INPUT);
      rec.stop();
      expect(rec.events).toEqual([`rewind:${kind}Hit`, `play:${kind}Hit`]);
      expect([e.hp, e.deadFrames]).toEqual([0, hitEffectTicks - 1]);
      expect(f.sparks).toEqual([]);
    });
  }

  test("an Owl takes 2 sparks: the first leaves it hurt", () => {
    const { f, e } = withOnly("owl", { x: 100, y: 100 });
    expect(e.hp).toBe(enemyHp.owl);
    sparkAt(f, 100, 100);
    f.update(NO_INPUT);
    expect([e.hp, e.deadFrames]).toEqual([1, 0]);
    expect(f.snapshot().enemies[0]?.hp).toBe(1);
    sparkAt(f, e.x, e.y);
    f.update(NO_INPUT);
    expect(e.hp).toBe(0);
    expect(e.deadFrames).toBeGreaterThan(0);
  });

  test("a diving kill scores more than a kill in formation", () => {
    const a = withOnly("moth", { x: 100, y: 100 });
    sparkAt(a.f, 100, 100);
    a.f.update(NO_INPUT);
    expect(a.f.score()).toBe(points("moth", false));

    const b = withOnly("moth", { x: 100, y: 100 });
    b.e.state = "diving";
    b.e.outOfFormation = true;
    b.e.path = [{ p0: { x: 100, y: 100 }, p1: { x: 100, y: 100 }, p2: { x: 100, y: 100 }, p3: { x: 100, y: 100 } }];
    b.e.tStep = 0.001;
    sparkAt(b.f, 100, 100);
    b.f.update(NO_INPUT);
    expect(b.f.score()).toBe(points("moth", true));
    expect(b.f.score()).toBeGreaterThan(a.f.score());
  });

  test("an enemy flying back to the formation after its dive still scores the diving points", () => {
    const { f, e } = withOnly("owl", { x: 100, y: 100 });
    e.outOfFormation = true; // "joining" after its swoop, its slot far above
    e.home = { x: 100, y: 40 };
    e.hp = 1;
    sparkAt(f, 100, 98);
    f.update(NO_INPUT);
    expect(f.score()).toBe(points("owl", true));
  });
});

describe("lives", () => {
  test("an enemy shot touching the firefly costs a life; it comes back after a pause", () => {
    const { f } = withOnly("moth", { x: 30, y: 40 });
    f.shots.push({ x: 112, y: playerY - 3, dx: 0, dy: 0 });
    const rec = recordSounds();
    f.update(NO_INPUT);
    rec.stop();
    expect(rec.events).toContain("play:lifeLost");
    expect([f.lives, f.respawn]).toEqual([startLives - 1, respawnTicks - 1]);
    run(f, 50, { left: true, space: true });
    expect(f.player.x).toBe(112);
    expect(f.sparks).toEqual([]);
    run(f, respawnTicks);
    expect(f.respawn).toBe(0);
    expect(f.gameOver()).toBe(false);
  });

  test("shots still falling when the firefly comes back are cleared, so it is not hit at once", () => {
    const { f } = withOnly("moth", { x: 30, y: 40 });
    f.lives = startLives;
    f.respawn = 0;
    f.loseLife();
    run(f, respawnTicks - 1);
    f.shots.push({ x: 112, y: playerY - 6, dx: 0, dy: 3 });
    f.update(NO_INPUT);
    expect(f.respawn).toBe(0);
    expect(f.shots).toEqual([]);
    f.update(NO_INPUT);
    expect(f.lives).toBe(startLives - 1);
  });

  test("an enemy touching the firefly costs a life, and that enemy dies too", () => {
    const { f, e } = withOnly("wasp", { x: 112, y: playerY });
    f.update(NO_INPUT);
    expect(f.lives).toBe(startLives - 1);
    expect(e.hp).toBe(0);
  });

  test("a formation Moth ramming the firefly dies but scores nothing", () => {
    const { f, e } = withOnly("moth", { x: 112, y: playerY });
    f.update(NO_INPUT);
    expect([f.score(), f.lives]).toEqual([0, startLives - 1]);
    expect(e.deadFrames).toBeGreaterThan(0);
  });

  test("a diving Owl ramming the firefly leaves the score unchanged", () => {
    const { f, e } = withOnly("owl", { x: 112, y: playerY });
    divingAt(e, 112, playerY);
    f.points = 1234;
    f.update(NO_INPUT);
    expect([f.score(), f.lives, e.hp]).toEqual([1234, startLives - 1, 0]);
  });

  test("shooting a diving Owl still scores 400", () => {
    const { f, e } = withOnly("owl", { x: 100, y: 100 });
    divingAt(e, 100, 100);
    sparkAt(f, 100, 100);
    f.update(NO_INPUT);
    expect(f.score()).toBe(400);
  });

  test("the third lost life ends the run once the burst and the results have played", () => {
    const { f } = withOnly("moth", { x: 30, y: 40 });
    f.points = 1234;
    for (let life = 0; life < startLives; life++) {
      expect(f.gameOver()).toBe(false);
      f.shots.push({ x: f.player.x, y: playerY, dx: 0, dy: 0 });
      f.update(NO_INPUT);
      expect(f.lives).toBe(startLives - 1 - life);
      run(f, respawnTicks);
    }
    expect(f.gameOver()).toBe(false);
    expect(f.results).toBeGreaterThan(0);
    run(f, f.results);
    expect(f.gameOver()).toBe(true);
    expect(f.snapshot().over).toBe(true);
    expect(f.score()).toBe(1234);
  });
});

describe("stages", () => {
  test("on the last life, a rammed last enemy does not start the next stage: the run ends on stage 1", () => {
    const { f } = withOnly("wasp", { x: 112, y: playerY });
    f.lives = 1;
    f.update(NO_INPUT);
    run(f, respawnTicks + hitEffectTicks + resultsTicks);
    expect([f.over, f.stage]).toEqual([true, 1]);
  });

  test("with lives left, a rammed last enemy still starts the next stage", () => {
    const { f } = withOnly("wasp", { x: 112, y: playerY });
    f.lives = 2;
    f.update(NO_INPUT);
    run(f, respawnTicks);
    expect([f.respawn, f.lives, f.stage, f.over]).toEqual([0, 1, 2, false]);
  });

  test("on the last life, shooting the last enemy on the tick the firefly is hit still ends the run on stage 1", () => {
    const { f } = withOnly("moth", { x: 100, y: 100 });
    f.lives = 1;
    sparkAt(f, 100, 100);
    f.shots.push({ x: 112, y: playerY - 3, dx: 0, dy: 0 });
    f.update(NO_INPUT);
    expect(f.lives).toBe(0);
    expect(f.enemies.every((e) => e.deadFrames > 0)).toBe(true);
    run(f, respawnTicks + hitEffectTicks + resultsTicks);
    expect([f.over, f.stage]).toEqual([true, 1]);
  });

  test("when the last enemy is dead and its hit effect has played, the next stage starts", () => {
    const { f } = withOnly("moth", { x: 100, y: 100 });
    sparkAt(f, 100, 100);
    f.shots.push({ x: 20, y: 0, dx: 0, dy: 0 });
    f.update(NO_INPUT);
    expect(f.stage).toBe(1);
    run(f, hitEffectTicks - 2);
    expect(f.stage).toBe(1);
    f.update(NO_INPUT);
    expect(f.stage).toBe(2);
    expect(f.stageTick).toBe(0);
    expect(f.enemies.length).toBe(40);
    expect(f.diveTimer).toBe(difficulty(2).diveInterval);
    expect(f.shots).toEqual([]);
    const rec = recordSounds();
    f.update(NO_INPUT);
    rec.stop();
    expect(rec.events).toContain("play:stage");
  });
});

describe("payout", () => {
  const games: Game[] = [];
  afterEach(() => {
    for (const g of games.splice(0)) g.dispose();
  });

  test("a paid run played to game over pays its score in tickets", () => {
    rng.seed(1);
    const game = new Game(null, {
      restore: {
        highScores: noHighScores,
        tokens: 1,
        tickets: 0,
        arcadeWon: false,
        prizes: [],
        player: { x: 80, y: 92, dir: "DOWN" },
      },
    });
    games.push(game);
    // Walk up to the Firefly cabinet and press Space.
    for (let t = 0; t < 31; t++) game.step(held({ up: true }));
    for (let t = 0; t < 40; t++) game.step(held({ right: true }));
    game.step(held({ up: true, space: true }));
    expect(game.snapshot().software).toBe("firefly");

    let score = 0;
    for (let t = 0; t < 40_000 && game.snapshot().menu !== "payout"; t++) {
      game.step(held({ space: t % 2 === 0, left: t % 400 < 100, right: t % 400 >= 200 && t % 400 < 300 }));
      const sw = game.snapshot().sw;
      if (sw !== null) score = fireflySnapshot(sw).score;
    }
    const s = game.snapshot();
    expect(s.menu).toBe("payout");
    expect(score).toBeGreaterThan(0);
    expect(s.payout?.score).toBe(score);
    expect(s.payout?.total).toBe(ticketsFor(score));
    expect(s.arcade.tickets).toBe(ticketsFor(score));
  });
});

describe("entry waves", () => {
  const enemies = new FireflySoftware().enemies;
  const at = (row: number, col: number): Enemy | undefined => enemies.find((e) => e.row === row && e.col === col);

  test("every Owl waits longer than the whole of wave 1", () => {
    const wave1 = entryWaves[0]?.pairs.flat() ?? [];
    const wave1Waits = enemies.filter((e) => wave1.some((s) => s.row === e.row && s.col === e.col)).map((e) => e.wait);
    expect(wave1Waits.length).toBe(8);
    for (const owl of enemies.filter((e) => e.kind === "owl"))
      expect(owl.wait).toBeGreaterThan(Math.max(...wave1Waits));
  });

  test("each wave flies in as pairs: equal waits, two different paths", () => {
    for (const w of entryWaves) {
      const waits = new Set<number>();
      for (const [a, b] of w.pairs) {
        const ea = at(a.row, a.col);
        const eb = at(b.row, b.col);
        expect(ea?.wait).toBe(eb?.wait ?? -1);
        const pa = ea?.path?.[0]?.p0 ?? { x: 0, y: 0 };
        const pb = eb?.path?.[0]?.p0 ?? { x: 0, y: 0 };
        if (w.split) expect(pb.x).toBe(fieldWidth - pa.x);
        else expect(Math.hypot(pb.x - pa.x, pb.y - pa.y)).toBeCloseTo(entryPairOffset);
        waits.add(ea?.wait ?? -1);
      }
      expect(waits.size).toBe(4);
    }
  });
});

/** Puts the Owl hovering at x with its beam on, just switched on. */
function beamingAt(e: Enemy, x: number): void {
  e.state = "beaming";
  e.outOfFormation = true;
  e.x = x;
  e.y = beamY;
  e.path = null;
  e.beamTicks = beamTicks;
}

describe("tractor beam", () => {
  test("an Owl dive is sometimes a beam dive: it stops low over the firefly and beams", () => {
    const { f, e } = withOnly("owl", { x: 100, y: 40 });
    e.state = "formation";
    e.home = { x: 100, y: 40 };
    rng.seed(4);
    const seen = new Set<string>();
    for (let t = 0; t < 4000 && !seen.has("beaming"); t++) {
      f.update(NO_INPUT);
      seen.add(e.state);
      if (f.respawn > 0) break;
    }
    expect(seen.has("beaming")).toBe(true);
    expect(e.y).toBe(beamY);
  });

  test("a beaming Owl over the firefly captures it: a life gone, no burst, the capture sound", () => {
    const { f, e } = withOnly("owl", { x: 30, y: 40 });
    beamingAt(e, 112 + beamWidth / 2 - 1);
    const rec = recordSounds();
    f.update(NO_INPUT);
    rec.stop();
    expect(f.captured).toBe(true);
    expect([f.lives, f.respawn]).toEqual([startLives - 1, respawnTicks - 1]);
    expect(rec.events).toContain("play:capture");
    expect(rec.events).not.toContain("play:lifeLost");
    expect(e.hp).toBe(enemyHp.owl);
  });

  test("a firefly outside the beam is not captured", () => {
    const { f, e } = withOnly("owl", { x: 30, y: 40 });
    beamingAt(e, 112 + beamWidth / 2 + 1);
    run(f, 10);
    expect([f.captured, f.lives]).toEqual([false, startLives]);
  });

  test("the beam plays its sound and ends after beamTicks, and the Owl flies home", () => {
    const { f, e } = withOnly("owl", { x: 30, y: 40 });
    f.player.x = 20;
    e.home = { x: 100, y: 40 };
    const rec = recordSounds();
    beamingAt(e, 180);
    run(f, beamTicks - 1);
    expect(e.state).toBe("beaming");
    f.update(NO_INPUT);
    rec.stop();
    expect(rec.events).toContain("play:beam");
    expect(e.state).toBe("joining");
  });

  test("the captive is pulled up to its Owl, then follows it in formation and in a dive", () => {
    const { f, e } = withOnly("owl", { x: 30, y: 40 });
    e.home = { x: 100, y: 40 };
    beamingAt(e, 112);
    f.update(NO_INPUT);
    const captive = f.captive;
    expect(captive?.y).toBeGreaterThan(beamY);
    for (let t = 0; t < 400 && e.state !== "formation"; t++) f.update(NO_INPUT);
    expect(e.state).toBe("formation");
    expect(f.captive).toEqual({ owl: e, x: e.x, y: e.y - 16, hostile: false });
    divingAt(e, 60, 150);
    e.hp = 2;
    run(f, 5);
    expect(f.captive).toEqual({ owl: e, x: e.x, y: e.y - 16, hostile: false });
  });

  test("an Owl holding a captive does not beam again", () => {
    const { f, e } = withOnly("owl", { x: 30, y: 40 });
    beamingAt(e, 112);
    f.update(NO_INPUT);
    run(f, respawnTicks);
    beamingAt(e, 112);
    run(f, 5);
    expect(f.lives).toBe(startLives - 1);
  });

  test("a capture on the last life ends the run after respawnTicks and the results", () => {
    const { f, e } = withOnly("owl", { x: 30, y: 40 });
    f.lives = 1;
    beamingAt(e, 112);
    f.update(NO_INPUT);
    expect(f.lives).toBe(0);
    run(f, respawnTicks - 1 + resultsTicks - 1);
    expect(f.gameOver()).toBe(false);
    f.update(NO_INPUT);
    expect(f.gameOver()).toBe(true);
  });
});

/** A run on its -RESULTS- screen, `shown` ticks in. */
function onResults(shown: number, i: Partial<Input> = {}): FireflySoftware {
  const f = new FireflySoftware();
  f.lives = 1;
  f.loseLife();
  run(f, respawnTicks, i);
  expect(f.results).toBe(resultsTicks);
  run(f, shown, i);
  return f;
}

describe("results skip", () => {
  test("fire pressed once the minimum has shown ends the run on that tick", () => {
    const f = onResults(resultsSkipTicks);
    f.update(held({ space: true }));
    expect(f.gameOver()).toBe(true);
  });

  test("fire pressed before the minimum does not skip", () => {
    const f = onResults(resultsSkipTicks - 1);
    f.update(held({ space: true }));
    expect(f.gameOver()).toBe(false);
  });

  test("fire held on from play into the screen does not skip it", () => {
    const f = onResults(resultsSkipTicks, { space: true });
    run(f, resultsTicks - resultsSkipTicks - 1, { space: true });
    expect(f.gameOver()).toBe(false);
    f.update(held({ space: true }));
    expect(f.gameOver()).toBe(true);
  });

  test("fire held into the screen, released and pressed again skips it", () => {
    const f = onResults(resultsSkipTicks, { space: true });
    f.update(NO_INPUT);
    f.update(held({ space: true }));
    expect(f.gameOver()).toBe(true);
  });

  test("with no input the screen runs its full resultsTicks", () => {
    const f = onResults(resultsTicks - 1);
    expect(f.gameOver()).toBe(false);
    f.update(NO_INPUT);
    expect(f.gameOver()).toBe(true);
  });
});

/** A software with only an Owl at (x, y) holding a captive above it, and the firefly back in play. */
function holding(x: number, y: number): { f: FireflySoftware; e: Enemy } {
  const r = withOnly("owl", { x, y });
  r.f.captive = { owl: r.e, x, y: y - 16, hostile: false };
  return r;
}

describe("rescue", () => {
  test("shooting a diving Owl that holds a captive frees it: the firefly turns dual, with the rescue sound", () => {
    const { f, e } = holding(60, 150);
    divingAt(e, 60, 150);
    sparkAt(f, 60, 150);
    const rec = recordSounds();
    f.update(NO_INPUT);
    expect(f.dual).toBe(false);
    expect(f.captive?.hostile).toBe(false);
    expect(f.captive?.owl).toBeNull();
    for (let i = 0; i < 200 && !f.dual; i++) f.update(NO_INPUT);
    rec.stop();
    expect(f.dual).toBe(true);
    expect(f.captive).toBeNull();
    expect(rec.events).toContain("play:rescue");
  });

  test("a captive that is docking cannot be shot", () => {
    const { f } = holding(60, 60);
    f.captive = { owl: null, x: 60, y: 40, hostile: false };
    sparkAt(f, 60, 42);
    f.update(NO_INPUT);
    expect(f.captive).not.toBeNull();
    expect(f.score()).toBe(0);
  });

  test("a rescue while the firefly is respawning or the game is over does not turn it dual", () => {
    for (const state of ["respawn", "over"] as const) {
      const { f, e } = holding(60, 150);
      divingAt(e, 60, 150);
      if (state === "respawn") f.respawn = 30;
      else f.over = true;
      f["shootDown"](e);
      expect(f.captive).toBeNull();
      expect(f.dual).toBe(false);
    }
  });

  test("shooting the Owl in formation leaves the firefly single; the captive turns hostile and dives", () => {
    const { f, e } = holding(60, 60);
    e.hp = 1;
    sparkAt(f, 60, 60);
    f.update(NO_INPUT);
    expect(f.dual).toBe(false);
    expect(f.captive?.hostile).toBe(true);
    const y = f.captive?.y ?? 0;
    run(f, 5);
    expect(f.captive?.y).toBeGreaterThan(y);
    run(f, 400);
    expect(f.captive).toBeNull();
  });

  test("a hostile captive touching the firefly costs a life", () => {
    const { f } = holding(60, 60);
    f.enemies = [];
    f.captive = { owl: null, x: 112, y: playerY - 4, hostile: true };
    f.update(NO_INPUT);
    expect(f.lives).toBe(startLives - 1);
  });

  for (const t of [
    { where: "in formation", diving: false, pts: captivePoints.formation },
    { where: "diving", diving: true, pts: captivePoints.diving },
  ]) {
    test(`a spark that hits the captive ${t.where} destroys it for ${t.pts}, and the firefly stays single`, () => {
      const { f, e } = holding(60, 100);
      if (t.diving) divingAt(e, 60, 100);
      e.hp = 2;
      sparkAt(f, 60, 84);
      f.update(NO_INPUT);
      expect(f.captive).toBeNull();
      expect(f.dual).toBe(false);
      expect(e.hp).toBe(2);
      expect(f.score()).toBe(t.pts);
    });
  }
});

describe("dual firefly", () => {
  test("fires 2 sparks per press, 8px either side, with the cap doubled", () => {
    const f = new FireflySoftware();
    f.stageTick = stageIntroTicks + 1;
    f.dual = true;
    f.update(held({ space: true }));
    expect(f.sparks.map((s) => s.x)).toEqual([104, 120]);
    let most = 0;
    for (let t = 0; t < 200; t++) {
      f.update(held({ space: true }));
      most = Math.max(most, f.sparks.length);
    }
    expect(most).toBe(2 * maxSparks);
  });

  test("a shot 8px to the side hits the dual but misses the single", () => {
    const single = new FireflySoftware();
    single.enemies = [];
    single.shots = [{ x: 120, y: playerY, dx: 0, dy: 0 }];
    single.update(NO_INPUT);
    expect(single.lives).toBe(startLives);

    const dual = new FireflySoftware();
    dual.enemies = [];
    dual.dual = true;
    dual.shots = [{ x: 120, y: playerY, dx: 0, dy: 0 }];
    dual.update(NO_INPUT);
    expect(dual.dual).toBe(false);
    expect(dual.lives).toBe(startLives);
    expect(dual.respawn).toBe(0);
    expect(dual.shots).toEqual([]);
    // The left half lives on, where it was.
    expect(dual.player.x).toBe(104);
  });

  test("a dual firefly is not beamed", () => {
    const { f, e } = withOnly("owl", { x: 30, y: 40 });
    f.dual = true;
    beamingAt(e, 112);
    run(f, 5);
    expect([f.captured, f.lives, f.dual]).toEqual([false, startLives, true]);
  });
});

/** A settled software whose only enemy is one `kind`, about to dive; returns its path, tick by tick, until it is back in formation. */
function diveTrack(kind: EnemyKind): { start: Vec; home: Vec; track: Vec[]; back: boolean } {
  rng.seed(5);
  const f = settled();
  const e = f.enemies.find((c) => c.kind === kind);
  if (e === undefined) throw new Error(`no ${kind}`);
  f.enemies = [e];
  f.player.x = 40;
  f.update(NO_INPUT);
  if (e.state !== "diving") throw new Error(`the ${kind} did not dive`);
  f.diveTimer = 1_000_000;
  const start = { x: e.x, y: e.y };
  const state = (): string => e.state;
  const track: Vec[] = [];
  for (let t = 0; t < 1000 && state() !== "formation"; t++) {
    f.update(NO_INPUT);
    if (state() === "diving") track.push({ x: e.x, y: e.y });
  }
  return { start, home: e.home, track, back: state() === "formation" };
}

describe("dive shapes", () => {
  test("a Moth loops above its slot first, then sweeps off the bottom", () => {
    const { start, track, back } = diveTrack("moth");
    const lowest = track.reduce((i, p, n) => (p.y > (track[i]?.y ?? 0) ? n : i), 0);
    expect(track.slice(0, lowest).some((p) => p.y < start.y - 16)).toBe(true);
    expect(track.at(-1)?.y).toBeGreaterThan(fieldHeight);
    expect(back).toBe(true);
  });

  test("a Wasp swoops down and curves back up to its slot without leaving the field", () => {
    const { start, track, back } = diveTrack("wasp");
    expect(Math.max(...track.map((p) => p.y))).toBeGreaterThan(playerY - 60);
    expect(track.every((p) => p.y <= fieldHeight)).toBe(true);
    const last = track.at(-1);
    expect(Math.hypot((last?.x ?? 0) - start.x, (last?.y ?? 0) - start.y)).toBeLessThan(4);
    expect(back).toBe(true);
  });
});

describe("hit sounds", () => {
  test("an Owl's first spark plays owlHurt and its second plays owlKill", () => {
    const { f, e } = withOnly("owl", { x: 100, y: 120 });
    expect(e.hp).toBe(enemyHp.owl);
    const rec = recordSounds();
    sparkAt(f, e.x, e.y);
    f.update(NO_INPUT);
    expect(e.hp).toBe(1);
    sparkAt(f, e.x, e.y);
    f.update(NO_INPUT);
    rec.stop();
    expect(e.hp).toBe(0);
    expect(rec.events).toEqual(["rewind:owlHurt", "play:owlHurt", "rewind:owlKill", "play:owlKill"]);
  });
});

describe("dive sound", () => {
  test("starting a dive plays the dive swoop once", () => {
    const f = new FireflySoftware();
    const e = f.enemies.find((en) => en.kind === "moth");
    if (e === undefined) throw new Error("no moth");
    const rec = recordSounds();
    f.dive(e);
    rec.stop();
    expect(rec.events).toEqual(["rewind:dive", "play:dive"]);
  });
});

/** Stage 3, past its intro. */
function challenge(): FireflySoftware {
  const f = new FireflySoftware();
  f.jumpTo(3);
  f.stageTick = stageIntroTicks + 1;
  return f;
}

describe("Challenging Stage", () => {
  test("stage 3 flies 5 waves of 8 that never shoot, dive or form up, and fly off unscored", () => {
    rng.seed(1);
    const f = new FireflySoftware();
    f.jumpTo(3);
    expect(f.challenge).toEqual({ hits: 0, tally: 0 });
    expect(f.enemies.length).toBe(challengeWaves * challengeWaveSize);
    expect(new Set(f.enemies.map((e) => e.wave)).size).toBe(challengeWaves);
    f.player.x = 0;
    const states = new Set<string>();
    for (let t = 0; t < 4000 && f.enemies.length > 0; t++) {
      f.update(NO_INPUT);
      for (const e of f.enemies) states.add(e.state);
      expect(f.shots).toEqual([]);
    }
    expect(f.enemies).toEqual([]);
    expect([...states].toSorted()).toEqual(["entering", "waiting"]);
    expect(f.score()).toBe(0);
    expect(f.challenge?.tally).toBe(tallyTicks);
  });

  test("an enemy flying through the firefly does not ram it", () => {
    const f = challenge();
    const e = defined(f.enemies[0]);
    divingAt(e, f.player.x, playerY);
    e.state = "entering";
    e.x = f.player.x;
    e.y = playerY;
    f.enemies = [e];
    f.update(NO_INPUT);
    expect(f.lives).toBe(startLives);
  });

  test("a hit scores as a diving kill, an Owl dies in one hit, and the last of a wave scores its wave bonus", () => {
    const f = challenge();
    const wave = f.enemies.filter((e) => e.row === 0);
    const owls = f.enemies.filter((e) => e.kind === "owl");
    expect(owls.length).toBeGreaterThan(0);
    expect(owls.every((e) => e.hp === 1)).toBe(true);
    f.enemies = wave;
    wave.forEach((e, i) => {
      divingAt(e, 20 + i * 24, 100);
      e.state = "entering";
      e.x = 20 + i * 24;
      e.y = 100;
    });
    for (const [i, e] of wave.entries()) {
      sparkAt(f, e.x, e.y);
      f.update(NO_INPUT);
      expect(f.challenge?.hits).toBe(i + 1);
    }
    const kills = wave.reduce((t, e) => t + points(e.kind, true), 0);
    expect(f.score()).toBe(kills + waveBonus(3));
    expect(f.bonuses.map((b) => b.points)).toEqual([waveBonus(3)]);
  });

  test("once the last enemy is gone the tally pays 100 a hit, then the next stage starts", () => {
    const f = challenge();
    f.enemies = [];
    f.challenge = { hits: 12, tally: 0 };
    f.update(NO_INPUT);
    expect(f.challenge.tally).toBe(tallyTicks);
    expect(f.score()).toBe(1200);
    run(f, tallyTicks - 1);
    expect(f.stage).toBe(3);
    f.update(NO_INPUT);
    expect(f.stage).toBe(4);
    expect(f.challenge).toBeNull();
    expect(f.enemies.length).toBe(40);
  });

  test("a perfect stage pays the 10,000 special bonus", () => {
    const f = challenge();
    f.enemies = [];
    f.challenge = { hits: 40, tally: 0 };
    f.update(NO_INPUT);
    expect(f.score()).toBe(perfectBonus);
  });
});

/** The ticks `e` takes to fly its whole path. */
const flightTicks = (e: Enemy): number => Math.ceil(1 / e.tStep);

/** Total turning of a path along 400 steps, in turns: a loop is about 1. */
function turns(path: Path): number {
  const f = newPathPatternFunc(path);
  let total = 0;
  let prev: number | null = null;
  for (let i = 1; i <= 400; i++) {
    const a = f((i - 1) / 400);
    const b = f(i / 400);
    const heading = Math.atan2(b.y - a.y, b.x - a.x);
    if (prev !== null) {
      let d = heading - prev;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      total += d;
    }
    prev = heading;
  }
  return Math.abs(total) / (2 * Math.PI);
}

describe("Challenging Stage flight", () => {
  const f = new FireflySoftware();
  f.jumpTo(3);
  const groups = Array.from({ length: challengeWaves }, (_, w) => f.enemies.filter((e) => e.row === w));
  const origins = new Set(Object.values(entryOrigins()).map((p) => `${p.x},${p.y}`));

  test("each group of 8 is one train: every pair flies the same path, side by side", () => {
    for (const g of groups) {
      const lead = defined(defined(g[0]).path);
      for (const e of g) {
        const path = defined(e.path);
        expect(path.length).toBe(lead.length);
        const d = {
          x: defined(path[0]).p0.x - defined(lead[0]).p0.x,
          y: defined(path[0]).p0.y - defined(lead[0]).p0.y,
        };
        expect([0, entryPairOffset]).toContain(Math.hypot(d.x, d.y));
        for (const [i, c] of path.entries()) {
          const l = defined(lead[i]);
          for (const k of ["p0", "p1", "p2", "p3"] as const) {
            expect(c[k].x - l[k].x).toBeCloseTo(d.x);
            expect(c[k].y - l[k].y).toBeCloseTo(d.y);
          }
        }
      }
    }
  });

  test("each group enters from an entry origin, loops through the middle of the screen and leaves off an edge", () => {
    for (const g of groups) {
      const path = defined(defined(g[0]).path);
      const start = defined(path[0]).p0;
      expect(origins).toContain(`${start.x},${start.y}`);
      expect(turns(path)).toBeGreaterThan(0.9);
      const fn = newPathPatternFunc(path);
      const ys = Array.from({ length: 101 }, (_, i) => fn(i / 100).y);
      expect(ys.some((y) => y >= 100 && y <= 200)).toBe(true);
      for (const e of g) {
        const end = defined(defined(e.path).at(-1)).p3;
        expect(end.x < -8 || end.x > fieldWidth + 8 || end.y < -8 || end.y > fieldHeight + 8).toBe(true);
      }
    }
  });

  test("they fly slower than an entry, and the next group sets off once the last has mostly gone", () => {
    for (const e of f.enemies) expect(e.tStep * pathLength(defined(e.path))).toBeLessThan(2);
    for (let w = 1; w < groups.length; w++) {
      const prev = defined(groups[w - 1]);
      const firstPrev = Math.min(...prev.map((e) => e.wait));
      const firstNext = Math.min(...defined(groups[w]).map((e) => e.wait));
      expect(firstNext - firstPrev).toBeGreaterThanOrEqual(flightTicks(defined(prev[0])) + 20);
      expect(firstNext - firstPrev).toBeLessThanOrEqual(flightTicks(defined(prev[0])) + 40);
    }
  });

  test("a player with 2 sparks and the real fire rules can shoot down all 40", () => {
    rng.seed(1);
    const g = new FireflySoftware();
    g.jumpTo(3);
    for (let t = 0; t < 6000 && g.challenge !== null && g.challenge.tally === 0; t++) g.update(bot(g));
    expect(g.challenge?.hits).toBe(challengeTotal);
    expect(g.score()).toBeGreaterThanOrEqual(perfectBonus);
  });
});

/** Ticks a spark fired now takes to meet `e` (the spark is checked after both move), and where `e` is then; null if never. */
function intercept(f: FireflySoftware, e: Enemy): Vec | null {
  if (e.path === null || e.state !== "entering") return null;
  const fn = newPathPatternFunc(e.path);
  for (let k = 0; k < 50; k++) {
    const sy = f.player.y - 10 - sparkSpeed * (k + 1);
    const t = e.t + (k + 1) * e.tStep;
    if (t >= 1) return null;
    const p = fn(t);
    if (Math.abs(sy - p.y) < enemyHalfSize[e.kind] + 4 - 1) return p;
  }
  return null;
}

/** A simple Challenging Stage player: lines up under the leading enemy's intercept and fires when one is lined up. */
function bot(f: FireflySoftware): Input {
  const live = f.enemies.filter((e) => e.deadFrames === 0 && e.state === "entering" && !aimedAt(f, e));
  const shots = live.flatMap((e) => {
    const p = intercept(f, e);
    return p === null ? [] : [{ e, p }];
  });
  const target = shots.toSorted((a, b) => b.e.t - a.e.t)[0];
  const lined = shots.find(({ p }) => Math.abs(p.x - f.player.x) < enemyHalfSize.moth);
  const goal = target?.p.x ?? live.toSorted((a, b) => b.t - a.t)[0]?.x ?? f.player.x;
  return held({
    left: goal < f.player.x - 1,
    right: goal > f.player.x + 1,
    space: lined !== undefined && f.fireDelay === 0 && f.sparks.length < maxSparks,
  });
}

/** A spark already in the air will meet `e`. */
function aimedAt(f: FireflySoftware, e: Enemy): boolean {
  if (e.path === null) return false;
  const fn = newPathPatternFunc(e.path);
  return f.sparks.some((s) => {
    for (let k = 1; k < 50; k++) {
      const t = e.t + k * e.tStep;
      if (t >= 1) return false;
      const p = fn(t);
      if (
        Math.abs(s.y - sparkSpeed * k - p.y) < enemyHalfSize[e.kind] + 4 &&
        Math.abs(s.x - p.x) < enemyHalfSize[e.kind] + 2
      )
        return true;
    }
    return false;
  });
}

describe("results", () => {
  test("every spark fired is counted, and every spark that hits", () => {
    const { f, e } = withOnly("owl", { x: 100, y: 100 });
    f.stageTick = 1000;
    f.update(held({ space: true }));
    expect(f.shotsFired).toBe(1);
    sparkAt(f, e.x, e.y);
    f.update(NO_INPUT);
    expect(f.hits).toBe(1);
    expect(f.snapshot()).toMatchObject({ shotsFired: 1, hits: 1 });
  });
});
