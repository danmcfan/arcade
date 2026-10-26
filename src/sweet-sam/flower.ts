// The bonus flower (#47): it appears below the bee home twice per level, once
// the bear has eaten `flowerDrops` honey drops (smoke pots count), and stays
// 9 to 10 s unless the bear eats it first. Eating it scores the level's
// `flowerPoints`, shown in the pixel font where it stood. The kinds and points
// are Pac-Man's fruit table (#68, the Dossier's Table A.1).

import * as rng from "../engine/rng.ts";
import { framesPerSecond } from "./constants.ts";
import { flowerPopupTicks } from "./bonusEat.ts";
import { newItems, pointToTile, tileSize, type Entity } from "./entity.ts";
import type { Board } from "./board.ts";

/** Honey drops eaten on a level when the first and the second flower appear. */
export const flowerDrops = [70, 170] as const;
/** The shortest and longest stay, in ticks, when the bear doesn't eat it. */
export const flowerStayMin = framesPerSecond * 9;
export const flowerStayMax = framesPerSecond * 10;

/**
 * Pac-Man's fruit table: the first level of each flower kind and its points;
 * kind k is frame k of flower.png. Levels 1, 2, 3–4, 5–6, 7–8, 9–10, 11–12, 13 on.
 */
const flowerTable = [
  { firstLevel: 1, points: 100 },
  { firstLevel: 2, points: 300 },
  { firstLevel: 3, points: 500 },
  { firstLevel: 5, points: 700 },
  { firstLevel: 7, points: 1000 },
  { firstLevel: 9, points: 2000 },
  { firstLevel: 11, points: 3000 },
  { firstLevel: 13, points: 5000 },
] as const;
export const flowerKinds = flowerTable.length;

/** The flower kind (0-based frame) for `level` (1-based). */
export function flowerKind(level: number): number {
  return Math.max(
    0,
    flowerTable.findLastIndex((row) => level >= row.firstLevel),
  );
}

/** Points for eating the flower on `level`. */
export function flowerPoints(level: number): number {
  return flowerTable.findLast((row) => level >= row.firstLevel)?.points ?? flowerTable[0].points;
}

/**
 * A stay between 9 s and 10 s from the seeded rng, as in Pac-Man. It reads
 * the rng's state rather than drawing from it, so the draws stay in the Go
 * game's order and the Go reference trace still matches.
 */
export function flowerStayTicks(): number {
  return flowerStayMin + (rng.state() % (flowerStayMax - flowerStayMin + 1));
}
/** Where the flower stands: the corridor below the bee home, centred under it. */
export const flowerX = 112;
export const flowerY = 164;
/** Items on a full maze: what "eaten" counts down from. */
const itemCount = newItems().length;

/**
 * Whether the bear stands where it eats the flower. As in Pac-Man, the fruit
 * straddles two tiles (here 13 and 14 of row 20) and is eaten by tile
 * occupancy, so a bear moving more than 1 px a tick cannot step over it.
 */
export function onFlower(e: Entity): boolean {
  const t = pointToTile(e.x, e.y);
  const right = pointToTile(flowerX, flowerY);
  return t.y === right.y && (t.x === right.x || t.x === pointToTile(flowerX - tileSize, flowerY).x);
}

/**
 * Runs at the end of a PLAY tick, after the items: the bear eats a flower
 * it stands on, otherwise the flower's time runs down; then a new flower
 * appears when enough honey drops are gone.
 */
export function updateFlower(s: Board): void {
  if (s.flowerTicks > 0) {
    if (onFlower(s.player)) {
      const points = flowerPoints(s.level);
      s.addScore(points);
      s.flowerPopup = { points, ticks: flowerPopupTicks };
      s.flowerTicks = 0;
      s.sound("sweetFlower");
    } else {
      s.flowerTicks--;
    }
  }

  const next = flowerDrops[s.flowersShown];
  if (next !== undefined && itemsEaten(s) >= next) {
    s.flowerTicks = flowerStayTicks();
    s.flowersShown++;
  }
}

/** Honey drops and smoke pots eaten on this level. */
export function itemsEaten(s: Board): number {
  return itemCount - s.items.filter((it) => it !== null).length;
}
