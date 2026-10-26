// Firefly's numbers: the formation, how each stage gets harder, and the
// points. Every tuning value is a named constant here; game.ts plays them.

/** The playfield: the cabinet screen, 224×288. */
export const fieldWidth = 224;
export const fieldHeight = 288;

/** A morph never sits in the formation: a diving Moth splits into three of them (`morphFromStage`). */
export type EnemyKind = "moth" | "wasp" | "owl" | "morph";

/** One place in the formation: its row (0 at the top), column and centre at sway 0. */
export interface Slot {
  kind: EnemyKind;
  row: number;
  col: number;
  x: number;
  y: number;
}

/**
 * The formation's rows from the top: 4 Owls, 2 rows of 8 Wasps, 2 rows of 10
 * Moths.
 */
const formationRows: readonly { kind: EnemyKind; count: number }[] = [
  { kind: "owl", count: 4 },
  { kind: "wasp", count: 8 },
  { kind: "wasp", count: 8 },
  { kind: "moth", count: 10 },
  { kind: "moth", count: 10 },
];
const formationTop = 40;
const rowSpacing = 16;
/** The px between neighbours in a row. */
const colSpacing = 16;

/** Every slot, row by row, left to right. */
export function formation(): Slot[] {
  return formationRows.flatMap(({ kind, count }, row) =>
    Array.from({ length: count }, (_, col) => ({
      kind,
      row,
      col,
      x: fieldWidth / 2 + (col - (count - 1) / 2) * colSpacing,
      y: formationTop + row * rowSpacing,
    })),
  );
}

/** How far the formation sways either side, in px, and the ticks of one full sway. */
export const swayAmplitude = 8;
const swayPeriod = 128;

/** The formation's x offset at `tick`: a triangle wave between ±`swayAmplitude`, whole pixels. */
export function swayOffset(tick: number): number {
  const phase = (tick % swayPeriod) / swayPeriod;
  const tri = phase < 0.5 ? phase * 4 - 1 : 3 - phase * 4;
  return Math.round(tri * swayAmplitude);
}

/** Ticks of one breath, and how much wider the formation is at its fullest (1/8 more). */
export const breathePeriod = 128;
const breatheGrowth = 1 / 8;
/** The point the formation breathes out from: the playfield's centre column, the top row. */
const breatheCentre = { x: fieldWidth / 2, y: formationTop };

/** The formation's scale `tick` ticks into breathing: 1 at the start of each breath, widest halfway. */
export function breathe(tick: number): number {
  const phase = (tick % breathePeriod) / breathePeriod;
  return 1 + breatheGrowth * (phase < 0.5 ? phase * 2 : 2 - phase * 2);
}

/**
 * What the formation is doing: swaying side to side while enemies fly in,
 * then breathing (expanding and contracting) once every one has arrived.
 */
export type FormationPhase = "sway" | "breathe";

/** The formation's clock: its phase, the stage tick, and the tick breathing began. */
export interface FormationState {
  phase: FormationPhase;
  ticks: number;
  breatheFrom: number;
}

/**
 * Where `slot` is in the formation `state`, in whole pixels: shifted by the
 * sway, or scaled out from the centre by the breath.
 */
export function formationPos(slot: { x: number; y: number }, state: FormationState): { x: number; y: number } {
  if (state.phase === "sway") return { x: slot.x + swayOffset(state.ticks), y: slot.y };
  const scale = breathe(state.ticks - state.breatheFrom);
  // Round away from the centre either side, so mirrored slots stay mirrored.
  const out = (d: number): number => Math.sign(d) * Math.round(Math.abs(d) * scale);
  return { x: breatheCentre.x + out(slot.x - breatheCentre.x), y: breatheCentre.y + out(slot.y - breatheCentre.y) };
}

/** Lives at the start of a run. */
export const startLives = 3;

/** Galaga's default bonus fighters: a life at `first` and `second` points, then every `every` after (#230). */
export const extraLifeThresholds = { first: 20_000, second: 70_000, every: 70_000 } as const;

/** The score of the next extra life after `score`: 20,000, 70,000, 140,000, 210,000 and so on. */
export function nextExtraLife(score: number): number {
  const { first, second, every } = extraLifeThresholds;
  if (score < first) return first;
  if (score < second) return second;
  return second + (Math.floor((score - second) / every) + 1) * every;
}

/** Ticks the "STAGE n" text shows before the enemies fly in. */
export const stageIntroTicks = 120;
/**
 * Ticks each run-start banner shows, inside stage 1's `stageIntroTicks`:
 * PLAYER 1, then STAGE 1, then READY until the firefly is let go (Galaga's).
 */
export const playerBannerTicks = 40;
export const stageBannerTicks = 40;
/** The last ticks of a respawn, after the burst, that READY shows before the firefly returns. */
export const readyTicks = 60;
/** Galaga's stage badges, largest first: the stage shows as the fewest of them. */
export const badgeValues = [50, 30, 20, 10, 5, 1] as const;
export type BadgeValue = (typeof badgeValues)[number];

/** The badges for `stage`, largest first: the stage split greedily into `badgeValues`. */
export function stageBadges(stage: number): BadgeValue[] {
  const out: BadgeValue[] = [];
  let left = stage;
  for (const v of badgeValues) {
    for (; left >= v; left -= v) out.push(v);
  }
  return out;
}

/** Ticks between badges as they are added, each with a tick, while a stage opens. */
export const badgeTickSpacing = 8;

/** How many of `stage`'s badges show `stageTick` ticks into it: one more every `badgeTickSpacing`, from tick 1. */
export function badgesShown(stage: number, stageTick: number): number {
  if (stageTick <= 0) return 0;
  return Math.min(stageBadges(stage).length, Math.floor((stageTick - 1) / badgeTickSpacing) + 1);
}

/** Where a wave flies in from (game.ts holds the curves). */
export type EntryCurve = "topCentre" | "lowerLeft" | "lowerRight" | "topRight" | "topLeft";

/** A formation place by row and column. */
export interface SlotRef {
  row: number;
  col: number;
}

/**
 * One entry wave: the curve it flies in on and its 4 pairs of slots, in the
 * order they set off. The two of a pair fly side by side: the first on the
 * curve, the second `entryPairOffset` px beside it, or mirrored when the wave
 * is `split` (wave 1 comes in as two mirrored streams).
 */
export interface EntryWave {
  curve: EntryCurve;
  split: boolean;
  pairs: readonly (readonly [SlotRef, SlotRef])[];
}

const pair = (a: [number, number], b: [number, number]): readonly [SlotRef, SlotRef] => [
  { row: a[0], col: a[1] },
  { row: b[0], col: b[1] },
];

/**
 * Galaga's 5 waves of 8 (Bees are Moths, Butterflies Wasps, Boss Galaga Owls):
 * 4 Wasps and 4 Moths from the top centre, split; 4 Owls and 4 Wasps from the
 * lower left; 8 Wasps from the lower right; 8 Moths from the top right; 8
 * Moths from the top left.
 */
export const entryWaves: readonly EntryWave[] = [
  {
    curve: "topCentre",
    split: true,
    pairs: [pair([1, 3], [3, 4]), pair([1, 4], [3, 5]), pair([2, 3], [4, 4]), pair([2, 4], [4, 5])],
  },
  {
    curve: "lowerLeft",
    split: false,
    pairs: [pair([0, 0], [1, 0]), pair([0, 1], [1, 1]), pair([0, 2], [1, 6]), pair([0, 3], [1, 7])],
  },
  {
    curve: "lowerRight",
    split: false,
    pairs: [pair([1, 2], [1, 5]), pair([2, 0], [2, 1]), pair([2, 2], [2, 5]), pair([2, 6], [2, 7])],
  },
  {
    curve: "topRight",
    split: false,
    pairs: [pair([3, 6], [3, 7]), pair([3, 8], [3, 9]), pair([4, 6], [4, 7]), pair([4, 8], [4, 9])],
  },
  {
    curve: "topLeft",
    split: false,
    pairs: [pair([3, 0], [3, 1]), pair([3, 2], [3, 3]), pair([4, 0], [4, 1]), pair([4, 2], [4, 3])],
  },
];

/** Pairs of a wave set off `entrySpacing` ticks apart, waves `entryWaveGap` ticks apart. */
export const entrySpacing = 12;
export const entryWaveGap = 70;
/** How far the second of a pair flies beside the first, in px. */
export const entryPairOffset = 16;

/** Speeds, in px per tick. Divers speed up on later stages (`Difficulty.diveSpeed`). */
export const playerSpeed = 2;
export const sparkSpeed = 6;
export const enemySpeed = 2;
export const shotSpeed = 3;
/** The most an enemy shot drifts sideways per tick, aiming at the firefly. */
export const shotMaxDrift = 1;

/** Sparks on the screen at once, and the fewest ticks between two. */
export const maxSparks = 2;
export const sparkCooldown = 8;

/** A dual firefly's two halves sit this far either side of the firefly's x. */
export const dualOffset = 8;

/** The x of each firefly in play: one, or a dual's two halves. */
export function halves(x: number, dual: boolean): number[] {
  return dual ? [x - dualOffset, x + dualOffset] : [x];
}

/** Points for shooting down the captured firefly: in formation or while its Owl dives (Galaga's 500/1000). */
export const captivePoints = { formation: 500, diving: 1000 } as const;

/** Px per tick a hostile captive dives, and steers toward the firefly. */
export const hostileSpeed = 2;
export const hostileSteer = 1;
/** Px per tick a rescued captive flies down to dock beside the firefly. */
export const dockSpeed = 3;
/** How near a hostile captive must come to a firefly half to ram it. */
export const captiveHalfSize = 12;

/** Ticks after a dive starts before its first shot, and between its shots. */
export const firstShotDelay = 18;
export const shotSpacing = 14;
/** A diver holds its shots until it is this far down, past its loop over the formation. */
export const diveShotMinY = 110;
/** An enemy stops shooting once it is within this many pixels of the firefly's row. */
export const shotCutoffMargin = 48;
/** How far below an enemy's centre its shot appears. */
export const shotSpawnOffset = 8;

/** How likely each kind is to be picked for a dive, relative to the others. Wasps dive most. */
export const diveWeight: Readonly<Record<EnemyKind, number>> = { moth: 2, wasp: 5, owl: 2, morph: 0 };

/**
 * From this stage a Moth picked to dive splits, one time in `morphChance`, into
 * three morphs (one trio on the screen at a time) that dive together, side by side, and fly off the bottom for
 * good. Shooting all three pays `morphBonus` (Galaga's scorpion trio).
 */
export const morphFromStage = 4;
export const morphChance = 4;
export const morphBonus = 1000;

/** Morphs in one trio. */
export const morphTrioSize = 3;
/** The px between the three morphs of a trio. */
export const morphSpacing = 16;

/**
 * The Owl's tractor beam (Galaga's Boss): a beam dive stops `beamHeight` px above
 * the firefly's row, in the bottom third, and beams for `beamTicks`. A firefly
 * whose centre is within `beamWidth` / 2 of the Owl's x is captured.
 */
export const beamHeight = 72;
export const beamWidth = 24;
export const beamTicks = 180;
/** The chance an Owl's dive is a beam dive, while no captive is held and no beam is on. */
export const beamDiveChance = 0.5;
/** Px per tick the beam pulls a captured firefly up to its Owl. */
export const captivePullSpeed = 1;
/** A captive sits this far above its Owl's centre. */
export const captiveOffset = 16;

/** Spark hits to kill each kind. */
export const enemyHp: Readonly<Record<EnemyKind, number>> = { moth: 1, wasp: 1, owl: 2, morph: 1 };
/** Half the hit box of each kind, in px: a spark or the firefly touching it hits. */
export const enemyHalfSize: Readonly<Record<EnemyKind, number>> = { moth: 6, wasp: 6, owl: 6, morph: 6 };

/** Ticks the hit effect plays on a killed enemy (5 frames of 15). */
export const hitEffectTicks = 75;
/** Ticks from losing a life to the next firefly, or to game over after the last. */
export const respawnTicks = 150;
/** The most ticks READY holds on the last respawn tick waiting for divers to go home; past it the firefly returns anyway (#339). */
export const respawnHoldTicks = 600;

/** What `banner()` needs of the game. */
export interface BannerState {
  stage: number;
  stageTick: number;
  respawn: number;
  lives: number;
  challenging: boolean;
}

/** A banner in the middle of the field: PLAYER 1, STAGE n, CHALLENGING STAGE or READY. */
export type Banner =
  { kind: "player" } | { kind: "stage"; stage: number } | { kind: "challenging" } | { kind: "ready" };

/** The words of each banner but STAGE n, which carries its number. */
const fixedBannerText: Readonly<Record<Exclude<Banner["kind"], "stage">, string>> = {
  player: "PLAYER 1",
  challenging: "CHALLENGING STAGE",
  ready: "READY",
};

/** The words a banner shows. */
export function bannerText(b: Banner): string {
  return b.kind === "stage" ? `STAGE ${b.stage}` : fixedBannerText[b.kind];
}

/** The banner in the middle of the field this tick, or null: STAGE n while a stage opens, PLAYER 1 / STAGE 1 / READY at the run start, READY before a respawn. */
export function banner(b: BannerState): Banner | null {
  if (b.lives === 0) return null;
  if (b.respawn > 0 && b.respawn <= readyTicks) return { kind: "ready" };
  // A stage cleared during the burst still opens on its STAGE n.
  if (b.stageTick > stageIntroTicks) return null;
  if (b.challenging) return { kind: "challenging" };
  if (b.stage === 1) {
    if (b.stageTick <= playerBannerTicks) return { kind: "player" };
    if (b.stageTick > playerBannerTicks + stageBannerTicks) return { kind: "ready" };
  }
  return { kind: "stage", stage: b.stage };
}

/** What each stage asks of the player. */
export interface Difficulty {
  /** Ticks between two dives starting. */
  diveInterval: number;
  /** Enemies that break off together in each dive. */
  diversPerDive: number;
  /** The most enemies diving at once, escorts aside: no dive starts while this many are out. */
  maxDiving: number;
  /** Shots each diving enemy drops. */
  shotsPerDive: number;
  /** Shots each of a diving Owl's escorts drops. */
  escortShots: number;
  /** The chance an enemy flying in at the stage start fires at the firefly. */
  entryShotChance: number;
  /** The most shots such an enemy fires on its way in (1 up to this many). */
  entryShots: number;
  /** Speed of a diving enemy, in px per tick. Entering and joining the formation stay at `enemySpeed`. */
  diveSpeed: number;
  /** The most a shot drifts sideways per tick, aiming at the firefly. */
  shotDrift: number;
}

const firstDiveInterval = 180;
const diveIntervalStep = 10;
const minDiveInterval = 75;
/** Stages 1-4 are gentle: one diver at a time. Two divers from stage 5. */
const lastGentleStage = 4;
/** Divers drop a second shot from this stage, a step after the second diver. */
const twoShotsFromStage = 6;
/** Escorts fire from this stage, a step after the second shot (stage 7 is a Challenging Stage). */
const escortsFireFromStage = 8;
/** From this stage a dive sends 3 enemies. */
const threeDiversFromStage = 9;
const firstMaxDiving = 2;
const maxDivingEvery = 4;
const maxMaxDiving = 5;
/** Two shots a diver drops from `twoShotsFromStage` up to stage `lastTwoShotStage`; then `maxShotsPerDive`. */
const lastTwoShotStage = 10;
const maxShotsPerDive = 3;
const firstEntryShotChance = 0.03;
const entryShotChanceStep = 0.02;
const maxEntryShotChance = 0.15;
/** Entering enemies fire 1 shot until this stage, then up to 2. Stage 1's fly-in never fires. */
const twoEntryShotsFromStage = 8;
/** Shots aim at `firstShotDrift` px per tick on stage 1, rising evenly to `shotMaxDrift` by `lastHarderStage`. */
const firstShotDrift = 0.5;
/** Dive speed grows by this fraction each stage after `lastFlatStage`, up to `lastHarderStage`. */
const lastFlatStage = 5;
const lastHarderStage = 10;
const diveSpeedGrowth = 0.05;

/**
 * Stage `stage` (1 is the first). Stages 1-4 send one diver at a time with one
 * shot; stage 5 sends two divers, stage 6 gives them two shots, escorts fire
 * from stage 8, and from stage 9 three divers. Dives come more often and more
 * may be out at once every few stages; shots aim harder up to stage 10 and
 * divers fly faster from 6 to 10.
 */
export function difficulty(stage: number): Difficulty {
  const n = stage - 1;
  const gentle = stage <= lastGentleStage;
  const late = Math.max(0, Math.min(lastHarderStage, stage) - lastFlatStage);
  const aimGrowth = Math.min(1, n / (lastHarderStage - 1));
  return {
    diveInterval: Math.max(minDiveInterval, firstDiveInterval - n * diveIntervalStep),
    diversPerDive: gentle ? 1 : stage < threeDiversFromStage ? 2 : 3,
    maxDiving: Math.min(maxMaxDiving, firstMaxDiving + Math.floor(n / maxDivingEvery)),
    shotsPerDive: stage < twoShotsFromStage ? 1 : stage <= lastTwoShotStage ? 2 : maxShotsPerDive,
    escortShots: stage < escortsFireFromStage ? 0 : 1,
    entryShotChance: stage === 1 ? 0 : Math.min(maxEntryShotChance, firstEntryShotChance + n * entryShotChanceStep),
    entryShots: stage < twoEntryShotsFromStage ? 1 : 2,
    diveSpeed: enemySpeed * (1 + diveSpeedGrowth * late),
    shotDrift: firstShotDrift + (shotMaxDrift - firstShotDrift) * aimGrowth,
  };
}

/**
 * Points for a kill in formation and while diving (Galaga's). A good run, about
 * four stages, scores 10,000 to 15,000: what a good Sweet Sam run scores.
 */
const killPoints: Readonly<Record<EnemyKind, { formation: number; diving: number }>> = {
  moth: { formation: 50, diving: 100 },
  wasp: { formation: 80, diving: 160 },
  owl: { formation: 150, diving: 400 },
  morph: { formation: 160, diving: 160 },
};

/** A diving Owl shot after `escortsKilled` of its escorts: 400, 800 or 1600 (Galaga's escort-kill bonus). */
const owlEscortPoints: readonly number[] = [400, 800, 1600];

export function points(kind: EnemyKind, diving: boolean, escortsKilled = 0): number {
  const p = killPoints[kind];
  if (kind === "owl" && diving) return owlEscortPoints[escortsKilled] ?? p.diving;
  return diving ? p.diving : p.formation;
}

/** Every fourth stage from stage 3 (3, 7, 11, ...) is a Challenging Stage: Galaga's bonus round. */
/** A Challenging Stage's enemies shot down, and ticks left of its tally once the last wave has gone (0 while it flies). */
export interface ChallengeState {
  hits: number;
  tally: number;
}

export function isChallengingStage(stage: number): boolean {
  return stage % 4 === 3;
}

/** Which Challenging Stage `stage` is: 0 for stage 3, 1 for stage 7, and so on. */
export function challengeIndex(stage: number): number {
  return Math.floor((stage - 3) / 4);
}

/** A Challenging Stage flies `challengeWaves` waves of `challengeWaveSize` past the firefly. */
export const challengeWaves = 5;
export const challengeWaveSize = 8;
/** Ticks between a Challenging Stage group's first pair finishing its flight and the next group setting off. */
export const challengeGroupGap = 30;
/** Ticks between two pairs of a Challenging Stage group setting off. */
export const challengeSpacing = 8;
/** Points per hit in the tally after a Challenging Stage. */
const tallyHitPoints = 100;
/** The bonus for a perfect Challenging Stage: every one of its 40 enemies. */
export const perfectBonus = 10_000;
export const challengeTotal = challengeWaves * challengeWaveSize;

/** Galaga's bonus for shooting down a whole wave, rising with each Challenging Stage. */
const waveBonuses: readonly number[] = [1000, 1000, 1500, 1500, 2000, 2000, 3000];

export function waveBonus(stage: number): number {
  return waveBonuses[Math.min(waveBonuses.length - 1, challengeIndex(stage))] ?? 1000;
}

/** The tally's bonus for `hits` enemies shot down: 100 each, or the perfect bonus for all 40. */
export function tallyBonus(hits: number): number {
  return hits === challengeTotal ? perfectBonus : hits * tallyHitPoints;
}

/** Ticks the "NUMBER OF HITS" tally shows after a Challenging Stage, before the next stage. */
export const tallyTicks = 240;
/** Ticks into the tally before its bonus line shows. */
export const tallyBonusDelay = 60;
/** Ticks the -RESULTS- screen shows after GAME OVER, before the run ends. */
export const resultsTicks = 300;
/** Ticks the -RESULTS- screen shows before a fresh press of fire may skip the rest of it (#347). */
export const resultsSkipTicks = 60;

/** Galaga's hit-miss ratio: hits as a percentage of shots fired, to 1 decimal ("0.0" with no shots). */
export function hitMissRatio(shotsFired: number, hits: number): string {
  if (shotsFired === 0) return "0.0";
  return ((hits / shotsFired) * 100).toFixed(1);
}

/** A second tap of up within this many ticks of the first is a double tap: the firecracker (#268). */
export const upDoubleTapTicks = 18;

/** Ticks the firecracker's flash bang takes to fade: one white flash, about a fifth of a second. */
export const flashBangTicks = 12;
