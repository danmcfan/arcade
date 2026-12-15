// Draws Firefly inside its cabinet: the night sky, the enemies (or their hit
// effects), an Owl's tractor beam, a captured firefly, enemy shots, sparks, the firefly (or its death effect), the
// score HUD shared with Sweet Sam (src/ui/dials.ts) and spare lives, stage badges, escort-kill bonuses, and "STAGE n" while a stage opens.

import {
  imageBadges,
  imageCaptive,
  imageCabinetFirefly,
  imageFirefly,
  imageFireflyBackground,
  imageHit,
  imageMorph,
  imageMoth,
  imageOwl,
  imageOwlHurt,
  imageShot,
  imageSpark,
  imageWasp,
} from "../engine/assets.ts";
import { sub, type Sprite } from "../engine/image.ts";
import type { Surface } from "../engine/surface.ts";
import { cabinetInsetLeft, cabinetInsetTop, drawOnScreen } from "../ui/cabinet.ts";
import { drawCharge } from "../ui/charge.ts";
import { rechargeHits, type FireflyAdvantages } from "./advantages.ts";
import { sweetie } from "../ui/sweetie16.ts";
import { drawScoreLabels, type ScoreDials } from "../ui/dials.ts";
import { scoreDialsAt } from "../ui/hudArt.ts";
import { drawTextCentered, type Ink } from "../ui/text.ts";
import { angle, frameAngle, type Bonus, type Captive, type Enemy, type Shot, type Spark, type Vec } from "./entity.ts";
import {
  badgesShown,
  badgeValues,
  beamHeight,
  beamWidth,
  fieldHeight,
  fieldWidth,
  challengeTotal,
  halves,
  hitEffectTicks,
  hitMissRatio,
  perfectBonus,
  tallyBonus,
  tallyBonusDelay,
  tallyTicks,
  type ChallengeState,
  respawnTicks,
  stageBadges,
  type EnemyKind,
  bannerText,
  type Banner,
  flashBangTicks,
} from "./rules.ts";

const ox = cabinetInsetLeft;
const oy = cabinetInsetTop;

/** Each enemy kind's rotation sheet. */
const enemySheets: Readonly<Record<EnemyKind, Sprite>> = {
  moth: imageMoth,
  wasp: imageWasp,
  owl: imageOwl,
  morph: imageMorph,
};

/** Every enemy frame is 16×16. */
const enemySize = 16;

/** Frames of the hit effect, each `hitFrameTicks` long. */
const hitFrameTicks = 15;
const hitFrameSize = 32;

/** The hit effect frame for `deadFrames` ticks left, centred on (x, y); nothing once it has played. */
function drawHit(screen: Surface, deadFrames: number, x: number, y: number): void {
  const col = Math.trunc((hitEffectTicks - deadFrames) / hitFrameTicks);
  if (col >= 5) return;
  const frame = sub(imageHit, col * hitFrameSize, 0, (col + 1) * hitFrameSize, hitFrameSize);
  screen.draw(frame, ox + x - hitFrameSize / 2, oy + y - hitFrameSize / 2);
}

function drawEnemy(screen: Surface, e: Enemy): void {
  if (e.state === "waiting") return;
  if (e.deadFrames > 0) {
    drawHit(screen, e.deadFrames, e.x, e.y);
    const age = hitEffectTicks - e.deadFrames;
    const color = { owl: sweetie.o, moth: sweetie.c, wasp: sweetie.y, morph: sweetie.g }[e.kind];
    const rays = { owl: 10, moth: 4, wasp: 6, morph: 3 }[e.kind];
    if (age < 24)
      for (let i = 0; i < rays; i++) {
        const a = (Math.PI * 2 * i) / rays + (e.kind === "wasp" ? age * 0.09 : Math.PI / 4);
        const d = 3 + age * 0.6;
        const x = ox + e.x + Math.cos(a) * d,
          y = oy + e.y + Math.sin(a) * d;
        screen.fillRect(x, y, age < 12 ? 3 : 1, age < 8 ? 2 : 1, color);
        if (e.kind === "owl" && age < 16) screen.fillRect(x + 1, y - 1, 1, 4, sweetie.y);
      }
    return;
  }
  const sheet = enemySheets[e.kind];
  const image = e.kind === "owl" && e.hp === 1 ? imageOwlHurt : sheet;
  const [row, col] = frameAngle(angle({ x: e.dx, y: e.dy }));
  const frame = sub(image, col * enemySize, row * enemySize, (col + 1) * enemySize, (row + 1) * enemySize);
  screen.draw(frame, ox + e.x - enemySize / 2, oy + e.y - enemySize / 2);
}

/** The beam's bands, each `beamBand` rows tall, scroll down a row every `beamScrollTicks`. */
const beamBand = 4;
const beamScrollTicks = 2;
const beamColours = [sweetie.c, sweetie.B] as const;
/** The beam's width just under the Owl; it widens to `beamWidth` at the firefly's row. */
const beamTopWidth = 8;

/** A beaming Owl's tractor beam: striped bands widening from under it down past the firefly's row. */
function drawBeam(screen: Surface, e: Enemy): void {
  if (e.state !== "beaming" || e.beamTicks === 0 || e.deadFrames > 0) return;
  const top = Math.round(e.y) + 8;
  // The Owl hovers `beamHeight` above the firefly's row; the beam reaches its bottom edge.
  const bottom = top + beamHeight;
  const scroll = Math.trunc(e.beamTicks / beamScrollTicks);
  for (let y = top; y < bottom; y++) {
    const w = 2 * Math.round((beamTopWidth + ((beamWidth - beamTopWidth) * (y - top)) / (bottom - 1 - top)) / 2);
    const stripe = Math.trunc((y - top + beamBand * 2 - (scroll % (beamBand * 2))) / beamBand) % 2;
    screen.fillRect(ox + Math.round(e.x) - w / 2, oy + y, w, 1, beamColours[stripe === 0 ? 0 : 1]);
  }
}

/**
 * Galaga's score dials: the score's six reels end at column 5, under "1UP"
 * (Galaga's 7670 ends at x 47), a tile left of Sweet Sam's; the high score's
 * end at column 16 under HIGH SCORE, as Sweet Sam's do.
 */
export const fireflyDialsAt = { score: { x: 0, y: 8 }, high: scoreDialsAt.high } as const;

/** Spare lives: Galaga's reserve ships, packed 16 apart from the bottom left corner (rows 34-35). */
function drawLives(screen: Surface, spare: number): void {
  for (let i = 0; i < spare; i++) screen.draw(imageFirefly, ox + 16 * i, oy + 8 * 34 - 1);
}

/** Badge slots in imageBadges are 16 wide; the 1 and 5 pennants fill half of theirs. */
const badgeSlot = 16;

function badgeWidth(v: number): number {
  return v < 10 ? badgeSlot / 2 : badgeSlot;
}

/**
 * The stage's badges along the bottom right, largest first and ending 2 short
 * of the edge. Each stands where it ends up, so they are added left to right.
 */
function drawBadges(screen: Surface, stage: number, stageTick: number): void {
  const badges = stageBadges(stage);
  let x = fieldWidth - 2 - badges.reduce((w, v) => w + badgeWidth(v), 0);
  for (const v of badges.slice(0, badgesShown(stage, stageTick))) {
    const sx = badgeValues.indexOf(v) * badgeSlot;
    screen.draw(sub(imageBadges, sx, 0, sx + badgeWidth(v), badgeSlot), ox + x, oy + fieldHeight - badgeSlot);
    x += badgeWidth(v);
  }
}

/** What drawing needs of the game (`FireflySoftware`). */
export interface FireflyView {
  stage: number;
  trail: readonly Vec[];
  glowTicks: number;
  constellation: readonly Vec[];
  firecrackers: number;
  advantages: Readonly<FireflyAdvantages>;
  stageTick: number;
  lives: number;
  player: Vec;
  respawn: number;
  over: boolean;
  sparks: readonly Spark[];
  enemies: readonly Enemy[];
  shots: readonly Shot[];
  bonuses: readonly Bonus[];
  /** The firefly in play was taken by a beam: no burst while it respawns. */
  captured: boolean;
  captive: Captive | null;
  /** Two fireflies, `dualOffset` either side of `player.x`. */
  dual: boolean;
  dials: ScoreDials;
  /** On a Challenging Stage: its hits, and ticks left of the tally (0 while it flies). */
  challenge: Readonly<ChallengeState> | null;
  /** Sparks fired and sparks that hit, for the -RESULTS- screen. */
  shotsFired: number;
  /** Ticks left of the firecracker's flash bang (#268). */
  flashBang: number;
  hits: number;
  score(): number;
  /** The banner showing (its kind: PLAYER 1, STAGE n, READY or CHALLENGING STAGE), or null. */
  banner(): Banner | null;
}

export function drawFirefly(screen: Surface, f: FireflyView): void {
  screen.draw(imageCabinetFirefly, 0, 0);
  drawOnScreen(screen, () => {
    drawField(screen, f);
  });
}

function drawField(screen: Surface, f: FireflyView): void {
  screen.draw(imageFireflyBackground, ox, oy);

  // GAME OVER, the results and the tally show on a clear field.
  const clear = f.lives === 0 || (f.challenge !== null && f.challenge.tally > 0);
  if (f.glowTicks > 0) {
    const stars = f.constellation;
    stars.forEach((p, i) => {
      const prev = stars[i - 1];
      if (prev && f.glowTicks > 12) screen.line(ox + p.x, oy + p.y, ox + prev.x, oy + prev.y, sweetie.b);
      const r = (i + Math.floor(f.glowTicks / 5)) % 3 === 0 ? 2 : 1;
      screen.fillRect(ox + p.x - r, oy + p.y, 2 * r + 1, 1, sweetie.c);
      screen.fillRect(ox + p.x, oy + p.y - r, 1, 2 * r + 1, sweetie.w);
    });
  }
  if (!clear) drawPlay(screen, f);

  if (f.respawn > 0) {
    // The firefly bursts like a hit enemy, over the first part of the pause;
    // one taken by a beam rides up as the captive instead.
    if (!f.captured) drawHit(screen, Math.max(0, hitEffectTicks - (respawnTicks - f.respawn)), f.player.x, f.player.y);
  } else if (f.lives > 0) {
    // Once the last life is gone the firefly stays gone, under GAME OVER, the results and the payout.
    if (!clear)
      f.trail.forEach((p, i) => {
        if (i % 2 !== 0) return;
        for (const x of halves(p.x, f.dual)) {
          screen.fillRect(
            ox + x - 1,
            oy + p.y + 5 + i,
            i < 6 ? 2 : 1,
            2,
            i < 4 ? sweetie.y : i < 7 ? sweetie.o : sweetie.r,
          );
        }
      });
    for (const x of halves(f.player.x, f.dual)) screen.draw(imageFirefly, ox + x - 8, oy + f.player.y - 8);
  }

  // The firecracker's flash bang: one white flash over the field, fading out.
  if (f.flashBang > 0) {
    const a = (0.4 * f.flashBang) / flashBangTicks;
    screen.fillRect(ox, oy, fieldWidth, fieldHeight, `rgba(244, 244, 244, ${a.toFixed(3)})`);
  }

  // Sweet Sam's HUD: the high score follows the score once the score passes it.
  drawScoreLabels(screen, ox, oy);
  f.dials.draw(screen, ox, oy);
  drawLives(screen, Math.max(0, f.lives - 1));
  drawBadges(screen, f.stage, f.stageTick);
  if (f.advantages.firecrackers > 0) {
    const hits = f.challenge?.hits ?? 0;
    drawCharge(
      screen,
      "firecracker",
      ox + 4 + 16 * Math.max(0, f.lives - 1),
      oy + 275,
      f.firecrackers > 0,
      hits / rechargeHits,
    );
    if (f.challenge !== null)
      drawTextCentered(
        screen,
        f.firecrackers > 0 ? "FUSE READY" : `FUSE ${hits}/${rechargeHits}`,
        ox + fieldWidth / 2,
        oy + 24,
        "yellow",
      );
  }

  const cx = ox + fieldWidth / 2;
  if (f.lives === 0) {
    if (f.respawn > 0) drawTextCentered(screen, "GAME OVER", cx, oy + 150, "orange");
    else drawResults(screen, f);
  } else if (f.challenge !== null && f.challenge.tally > 0) {
    drawTally(screen, f.challenge.hits, tallyTicks - f.challenge.tally);
  } else {
    const b = f.banner();
    if (b !== null) drawTextCentered(screen, bannerText(b), cx, oy + 150, bannerInk[b.kind]);
  }
}

/** Galaga's banner colours: PLAYER 1 in blue, the rest in yellow. */
const bannerInk: Readonly<Record<Banner["kind"], Ink>> = {
  player: "blue",
  stage: "yellow",
  challenging: "yellow",
  ready: "yellow",
};

/** Enemies (or their hit effects), beams, the captive, shots, sparks and bonus points. */
function drawPlay(screen: Surface, f: FireflyView): void {
  for (const e of f.enemies) drawBeam(screen, e);
  for (const e of f.enemies) drawEnemy(screen, e);
  if (f.captive !== null) screen.draw(imageCaptive, ox + f.captive.x - 8, oy + f.captive.y - 8);
  for (const s of f.shots) {
    screen.fillRect(ox + s.x - s.dx * 2, oy + s.y - 7, 1, 4, sweetie.r);
    screen.fillRect(ox + s.x - 1, oy + s.y - 5, 2, 2, sweetie.o);
    screen.draw(imageShot, ox + s.x - 2, oy + s.y - 4);
  }
  for (const s of f.sparks) screen.draw(imageSpark, ox + s.x - 4, oy + s.y - 4);
  // Galaga's escort-kill and wave bonuses: the points, where the enemy was shot.
  for (const b of f.bonuses) drawTextCentered(screen, `${b.points}`, ox + b.x, oy + b.y - 4, "blue");
}

/** After a Challenging Stage: "NUMBER OF HITS n", then the bonus, or "PERFECT!" and the special bonus. */
function drawTally(screen: Surface, hits: number, tick: number): void {
  const cx = ox + fieldWidth / 2;
  const perfect = hits === challengeTotal;
  if (perfect) drawTextCentered(screen, "PERFECT!", cx, oy + 120, "red");
  drawTextCentered(screen, `NUMBER OF HITS ${hits}/${challengeTotal}`, cx, oy + 140, "blue");
  if (tick < tallyBonusDelay) return;
  const bonus = perfect ? `SPECIAL BONUS ${perfectBonus}` : `BONUS ${tallyBonus(hits)}`;
  drawTextCentered(screen, bonus, cx, oy + 160, "yellow");
}

/** Galaga's end-of-run results: shots fired, hits and the hit-miss ratio. */
function drawResults(screen: Surface, f: FireflyView): void {
  const cx = ox + fieldWidth / 2;
  drawTextCentered(screen, "-RESULTS-", cx, oy + 110, "red");
  drawTextCentered(screen, `SHOTS FIRED ${f.shotsFired}`, cx, oy + 135, "yellow");
  drawTextCentered(screen, `NUMBER OF HITS ${f.hits}`, cx, oy + 150, "yellow");
  drawTextCentered(screen, `HIT-MISS RATIO ${hitMissRatio(f.shotsFired, f.hits)} %`, cx, oy + 165, "white");
}
