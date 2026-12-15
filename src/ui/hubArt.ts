// Pixel-art source for the hub room (ADR 0006): the walls, the floor and the
// three cabinets, as rows of Sweetie 16 letters (`sweetie` in
// src/ui/sweetie16.ts, `.` is blank).
// scripts/gen-ui-art.ts writes `roomRows()` to src/assets/images/arcade.png.
//
// The room is an arcade at night, filling the whole 160x144 Game Boy frame
// (#72): a dark wall from the ceiling's cyan neon tube down to the skirting,
// with the LED scoreboard in its marquee of bulbs (src/ui/tickerArt.ts) under
// the tube, and a navy arcade carpet with a sparse confetti print out to the
// frame's edges. The cabinets are classic uprights in their minigames'
// colours with black glass. On approach the side rails chase down to the
// buttons and the base lights spill onto the carpet. The overlays live in
// src/assets/images/screens.png. The wall around each cabinet stays empty for
// prizes (#22). The prize desk (src/ui/deskArt.ts) stands across the bottom
// of the floor.

import type { ArcadeTitle } from "../game/snapshot.ts";
import { deskPixel } from "./deskArt.ts";
import { tickerBoardPixel } from "./tickerArt.ts";

/** Size of the room image: the Game Boy's screen. */
export const roomWidth = 160;
export const roomHeight = 144;

/** The floor the player walks on: inside the walls, from the skirting down to the bottom wall. */
export const floorRect = { x: 24, y: 56, w: 112, h: 64 } as const;

/** The wall, top to bottom from the ceiling: neon tube, plain wall, then the skirting. */
const neonTube = ["k", "B", "c", "B", "n"] as const;
const skirting = ["p", "r", "k"] as const;

/** One 16x16 tile of the carpet's confetti print; `.` is the navy ground. */
export const carpetTile: readonly string[] = [
  "................",
  "..b.............",
  ".bbb.......p....",
  "..b.......p.....",
  ".........p......",
  "....t...........",
  "................",
  "..............c.",
  "........y.......",
  "....p...........",
  "...ppp......t...",
  "............tt..",
  ".b..............",
  "..........c.....",
  "......t.........",
  "................",
];

/**
 * One cabinet seen from the front, 16x24, a band of body colour between black
 * lines down each side: `1` its lit colour (marquee, buttons, coin slots), `w`
 * the marquee's lettering, `2` its trim (marquee, control panel), `3` its
 * body, `4` its shaded right side. The glass is always black (`k`).
 */
export const cabinetArt: readonly string[] = [
  ".kkkkkkkkkkkkkk.",
  "k31111111111113k",
  "k12ww122221ww124",
  "k32221111112223k",
  "k43333333333334k",
  ".k344444444443k.",
  ".k3kkkkkkkkkk3k.",
  ".k3kkkkkkkkkk3k.",
  ".k3kkkkkkkkkk3k.",
  ".k3kkkkkkkkkk3k.",
  ".k3kkkkkkkkkk3k.",
  ".k3kkkkkkkkkk3k.",
  ".k3kkkkkkkkkk3k.",
  ".k3kkwkkkkkkk3k.",
  "k3222k222w21223k",
  "k11111111111112k",
  "k34444444444443k",
  ".k333kkkkkk333k.",
  ".k333k4kk4k333k.",
  ".k333k1kk1k333k.",
  ".k333kkkkkk333k.",
  ".k344444444443k.",
  ".k222222222222k.",
  ".kkkkkkkkkkkkkk.",
];

/** Each cabinet's colours (Sweetie 16 letters for `1` to `4`): the colours of its minigame. */
export const cabinetColours: Readonly<
  Record<ArcadeTitle, readonly [lit: string, trim: string, body: string, side: string]>
> = {
  brassMonkey: ["g", "G", "t", "n"],
  sweet: ["y", "o", "r", "p"],
  firefly: ["c", "B", "b", "n"],
};

/** A cabinet's rows in its own colours, with black glass. */
export function cabinetRows(title: ArcadeTitle): string[] {
  const colours = cabinetColours[title];
  return cabinetArt.map((row) =>
    Array.from(row)
      .map((px) => {
        const n = "1234".indexOf(px);
        return n < 0 ? px : at(colours, n, "cabinet colour");
      })
      .join(""),
  );
}

/** Where a cabinet stands: its collision rect, in hub-image coordinates. */
export interface CabinetPlace {
  title: ArcadeTitle;
  rect: { x: number; y: number; w: number };
}

/** The room with every cabinet standing on it, centred on its collision rect's top edge. */
export function roomRows(cabinets: readonly CabinetPlace[]): string[] {
  const grid: string[][] = [];
  for (let y = 0; y < roomHeight; y++) {
    const row: string[] = [];
    for (let x = 0; x < roomWidth; x++) row.push(roomPixel(x, y));
    grid.push(row);
  }
  for (const c of cabinets) {
    const left = c.rect.x + Math.trunc((c.rect.w - at(cabinetArt, 0, "cabinet row").length) / 2);
    cabinetRows(c.title).forEach((row, dy) => {
      const gridRow = at(grid, c.rect.y + dy, "room row");
      Array.from(row).forEach((px, dx) => {
        if (px !== ".") gridRow[left + dx] = px;
      });
    });
  }
  return grid.map((row) => row.join(""));
}

function roomPixel(x: number, y: number): string {
  const f = floorRect;
  const desk = deskPixel(x, y);
  if (desk !== null) return desk;
  if (y < neonTube.length) return at(neonTube, y, "neon row");
  const board = tickerBoardPixel(x, y);
  if (board !== null) return board;
  if (y >= f.y - skirting.length && y < f.y) return at(skirting, y - (f.y - skirting.length), "skirting row");
  if (y < f.y) return "d";
  // The wall's shadow, then the carpet, its print lined up on the floor's corner.
  if (y === f.y) return "k";
  const px = at(at(carpetTile, (y - f.y) % 16, "carpet row"), (((x - f.x) % 16) + 16) % 16, "carpet pixel");
  return px === "." ? "n" : px;
}

/** `xs[i]`, throwing if the art is shorter than its layout expects. */
function at<T>(xs: ArrayLike<T>, i: number, what: string): T {
  const v = xs[i];
  if (v === undefined) throw new Error(`hub art: no ${what} at ${i}`);
  return v;
}

/** Lamps travel along the outside edges. Rail length is measured down from the marquee. */
export const powerFrames = [
  { name: "pilot", rail: 1, glow: 0 },
  { name: "upper", rail: 3, glow: 0 },
  { name: "middle", rail: 5, glow: 0 },
  { name: "lower", rail: 7, glow: 0 },
  { name: "controls", rail: 9, glow: 0 },
  { name: "skirt", rail: 11, glow: 1 },
  { name: "bright", rail: 12, glow: 2 },
  { name: "on", rail: 12, glow: 3 },
  { name: "fade", rail: 11, glow: 2 },
  { name: "offControls", rail: 9, glow: 1 },
  { name: "offLower", rail: 7, glow: 1 },
  { name: "offMiddle", rail: 5, glow: 0 },
  { name: "offUpper", rail: 3, glow: 0 },
  { name: "offPilot", rail: 1, glow: 0 },
] as const;

export type PowerFrame = (typeof powerFrames)[number]["name"];

/** One power frame: the cabinet and the carpet in front of it. The cabinet stands `powerCabinetX` px in. */
export const powerFrameWidth = 28;
export const powerFrameHeight = 36;
export const powerCabinetX = 6;

/** The Bayer 4x4 threshold map: an ordered dither keeps the light in whole pixels of the palette. */
const bayer = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
] as const;

/** How strong the pool of light is at each glow level, at its centre. */
const glowStrength = [0, 0.25, 0.6, 1.1] as const;

/** The pool of light's radii, in px. */
const poolRx = 13;
const poolRy = 7;

/**
 * screens.png: one row of `powerFrames` per cabinet in `cabinets`' order, each
 * frame the room around that cabinet with its side lights lit and its
 * light on the navy carpet, `.` wherever the room is unchanged. The light is
 * an ellipse in front of the cabinet, dithered to at most every other pixel.
 */
export function powerSheetRows(cabinets: readonly CabinetPlace[]): string[] {
  const room = roomRows(cabinets);
  const covered = new Set<string>();
  for (const c of cabinets) {
    cabinetArt.forEach((row, dy) => {
      Array.from(row).forEach((px, dx) => {
        if (px !== ".") covered.add(`${String(c.rect.x + dx)},${String(c.rect.y + dy)}`);
      });
    });
  }
  const sheet: string[] = [];
  for (const c of cabinets) {
    const left = c.rect.x - powerCabinetX;
    const band = Array.from({ length: powerFrameHeight }, () => "");
    for (const frame of powerFrames) {
      const grid = room.map((row) => Array.from(row));
      const [lit, trim] = cabinetColours[c.title];
      for (let i = 0; i < frame.rail; i++) {
        const edge = at(grid, c.rect.y + 5 + i, "cabinet rail");
        const inset = i < 9 ? 2 : 1;
        const tip = i === frame.rail - 1 && frame.name !== "on";
        const colour = tip || frame.name === "bright" ? "w" : lit;
        edge[c.rect.x + inset] = colour;
        edge[c.rect.x + 15 - inset] = colour;
      }
      if (frame.glow > 0) {
        const base = at(grid, c.rect.y + 22, "cabinet base");
        for (let i = 3; i <= 12; i++) base[c.rect.x + i] = frame.glow === 1 ? trim : lit;
      }
      const strength = glowStrength[frame.glow];
      const cx = c.rect.x + 7.5;
      const cy = c.rect.y + cabinetArt.length + 3;
      for (let y = c.rect.y; y < c.rect.y + powerFrameHeight; y++) {
        const gridRow = at(grid, y, "room row");
        const threshold = at(bayer, y % 4, "bayer row");
        for (let x = left; x < left + powerFrameWidth; x++) {
          if (y <= floorRect.y || gridRow[x] !== "n" || covered.has(`${String(x)},${String(y)}`)) continue;
          const r = Math.hypot((x - cx) / poolRx, (y - cy) / poolRy);
          if (r < 1 && Math.min(0.5, strength * (1 - r)) * 16 > at(threshold, x % 4, "bayer cell")) gridRow[x] = "b";
        }
      }
      for (let y = 0; y < powerFrameHeight; y++) {
        const roomRow = at(room, c.rect.y + y, "room row");
        const gridRow = at(grid, c.rect.y + y, "room row");
        let row = "";
        for (let x = left; x < left + powerFrameWidth; x++) {
          const px = at(gridRow, x, "room pixel");
          row += px === at(roomRow, x, "room pixel") ? "." : px;
        }
        band[y] = at(band, y, "frame row") + row;
      }
    }
    sheet.push(...band);
  }
  return sheet;
}
