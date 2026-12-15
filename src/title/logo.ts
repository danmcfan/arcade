// Moving light on the enamel, the three speed stripes and the lower chrome edge.
// Extract the masks once from the same pixels that are baked into title-logo.png.
import { sweetie } from "../ui/sweetie16.ts";
import { titleLogo, titleLogoWidth } from "../ui/titleArt.ts";

export interface LogoPixel {
  x: number;
  y: number;
  colour: string;
}

export const sheenPeriod = 210;
const sweepTicks = 76;
export const pulsePeriod = 120;
const enamel: LogoPixel[] = [];
const chrome: LogoPixel[] = [];
const wings: LogoPixel[] = [];
for (const [y, row] of titleLogo.entries()) {
  for (const [x, px] of Array.from(row).entries()) {
    if (y >= 32 && (px === "y" || px === "o" || px === "r")) {
      enamel.push({ x, y, colour: px === "y" ? sweetie.w : px === "o" ? sweetie.y : sweetie.o });
    }
    if (px === "c" || px === "B") {
      if (y >= 60) chrome.push({ x, y, colour: sweetie.w });
      if (y < 32 && (x < 70 || x > 124)) wings.push({ x, y, colour: sweetie.w });
    }
  }
}

/** Separate clocks let the lights cross occasionally without strobing. */
export function logoOverlay(tick: number): LogoPixel[] {
  const pixels: LogoPixel[] = [];
  const phase = tick % sheenPeriod;
  if (phase < sweepTicks) {
    const centre = phase * 3 + 26;
    for (const p of enamel) {
      const d = Math.abs(p.x + p.y - centre);
      if (d <= 3) pixels.push(d <= 1 ? { ...p, colour: sweetie.w } : p);
    }
  }
  const pulse = tick % pulsePeriod;
  const x = pulse * 2.5 - 6;
  for (const p of chrome) if (Math.abs(p.x - x) <= 5) pixels.push(p);
  const spread = pulse * 1.6 + 20;
  for (const p of wings) if (Math.abs(Math.abs(p.x - titleLogoWidth / 2) - spread) < 3) pixels.push(p);
  return pixels;
}

const lights = [
  [9, 17, 9],
  [23, 8, 55],
  [47, 17, 77],
  [66, 9, 25],
  [119, 9, 82],
  [139, 17, 30],
  [162, 8, 60],
  [183, 19, 8],
  [13, 89, 40],
  [175, 87, 70],
] as const;

/** Short four-point glints in the empty sky around the joystick. */
export function backLights(tick: number): LogoPixel[] {
  const pixels: LogoPixel[] = [];
  for (const [x, y, offset] of lights) {
    const phase = (tick + offset) % 96;
    if (phase >= 76) continue;
    const colour = phase < 18 || phase >= 54 ? sweetie.m : phase < 30 || phase >= 42 ? sweetie.B : sweetie.w;
    pixels.push({ x, y, colour });
    if (phase >= 31 && phase < 41) {
      const arm = phase >= 34 && phase < 38 ? sweetie.c : sweetie.b;
      for (const side of [-1, 1]) pixels.push({ x: x + side, y, colour: arm }, { x, y: y + side, colour: arm });
    }
  }
  return pixels;
}

/** A short attract-mode input sequence. The ball pivots around the socket.
 * A pressed cap sinks into its collar for a few frames and springs back up. */
export const controlPeriod = 180;
const stickPoses = [
  [0, 0],
  [14, 0],
  [23, -11],
  [44, -11],
  [53, 2],
  [74, 2],
  [82, 0],
  [116, 0],
  [123, -9],
  [133, -9],
  [144, 2],
  [155, 2],
  [161, 0],
] as const;

function stickOffset(tick: number): number {
  let start = 0;
  let from = 0;
  for (const [end, to] of stickPoses) {
    if (tick < end) return Math.round(from + ((to - from) * (tick - start)) / (end - start));
    from = to;
    start = end;
  }
  return 0;
}

function isLetter(px: string): px is keyof typeof sweetie {
  return Object.hasOwn(sweetie, px);
}

function lever(dx: number): LogoPixel[] {
  if (dx === 0) return [];
  const pixels: LogoPixel[] = [];
  const down = Math.abs(dx + 3) >= 6 ? 2 : 0;
  // Clear only the old handle above the fixed control deck.
  for (let y = 2; y < 28; y++) {
    for (let x = 79; x < (y < 21 ? 99 : 94); x++) {
      if (y >= 24 && (x < 82 || x > 89)) continue;
      const colour = y < 24 ? sweetie.k : sweetie.b;
      pixels.push({ x, y, colour });
    }
  }
  // Steel shaft meets the base at (85,28) for every angle.
  const shaft = [sweetie.k, sweetie.w, sweetie.l, sweetie.l, sweetie.b, sweetie.b, sweetie.k];
  for (let y = 17; y <= 28; y++) {
    const x = 85 + Math.round(((28 - y) * (4 + dx)) / (17 - down));
    shaft.forEach((colour, i) => {
      pixels.push({ x: x + i - 3, y, colour });
    });
  }
  for (let y = 2; y <= 20; y++) {
    for (let x = 79; x < 99; x++) {
      const px = titleLogo[y]?.[x];
      if (px !== undefined && isLetter(px)) pixels.push({ x: x + dx, y: y + down, colour: sweetie[px] });
    }
  }
  return pixels;
}

const levers = new Map<number, LogoPixel[]>();
for (let dx = -11; dx <= 2; dx++) levers.set(dx, lever(dx));

function press(pixels: LogoPixel[], x: number, age: number): void {
  if (age < 0 || age > 12) return;
  const dy = Math.min(3, age, 12 - age);
  for (let y = 21; y < 28; y++) {
    for (let i = x; i < x + 10; i++) {
      const px = titleLogo[y - dy]?.[i];
      const colour = y - dy >= 21 && px !== undefined && isLetter(px) ? sweetie[px] : sweetie.k;
      pixels.push({ x: i, y, colour });
    }
  }
  if (dy === 3) for (let i = 2; i < 8; i++) pixels.push({ x: x + i, y: 25, colour: sweetie.w });
}

/** A bright four-point glint rises from the enamel and contracts again. */
function sparkle(pixels: LogoPixel[], x: number, y: number, age: number): void {
  const r = 6 - Math.floor(Math.abs(age - 12) / 2);
  if (r <= 0) return;
  for (let i = -r; i <= r; i++) {
    const colour = Math.abs(i) < r - 1 ? sweetie.w : sweetie.y;
    pixels.push({ x: x + i, y, colour }, { x, y: y + i, colour });
  }
  if (r >= 4) for (const i of [-1, 1]) for (const j of [-1, 1]) pixels.push({ x: x + i, y: y + j, colour: sweetie.w });
}

export function controlOverlay(tick: number): LogoPixel[] {
  const t = tick % controlPeriod;
  const pixels = [...(levers.get(stickOffset(t)) ?? [])];
  for (const start of [24, 44, 137]) press(pixels, 97, t - start);
  for (const start of [65, 98, 151]) press(pixels, 108, t - start);
  sparkle(pixels, 19, 33, t);
  sparkle(pixels, 176, 60, t - 54);
  sparkle(pixels, 141, 33, t - 109);
  sparkle(pixels, 46, 66, t - 142);
  return pixels;
}
