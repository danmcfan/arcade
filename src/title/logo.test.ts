import { describe, expect, test } from "bun:test";
import { sweetie } from "../ui/sweetie16.ts";
import { titleLogo, titleLogoHeight, titleLogoWidth } from "../ui/titleArt.ts";
import { backLights, controlOverlay, controlPeriod, logoOverlay, sheenPeriod, pulsePeriod } from "./logo.ts";

function pulseX(tick: number): number {
  const core = logoOverlay(tick).filter((p) => p.y >= 60 && "Bc".includes(titleLogo[p.y]?.[p.x] ?? "."));
  return Math.min(...core.map((p) => p.x));
}

describe("joystick marquee", () => {
  test("one diagonal reflection travels through all six gold letters", () => {
    const lit = new Set<number>();
    for (let tick = 0; tick < sheenPeriod; tick++) {
      for (const p of logoOverlay(tick)) {
        if (p.y === 38 && p.colour === sweetie.w) lit.add(p.x);
      }
    }
    for (const x of [31, 58, 86, 116, 143, 169]) expect(lit.has(x)).toBe(true);
  });
  test("the joystick silhouette and transparent pixels are never painted over", () => {
    for (let t = 0; t < sheenPeriod; t++) {
      for (const { x, y } of logoOverlay(t)) {
        expect(x >= 0 && x < titleLogoWidth && y >= 0 && y < titleLogoHeight).toBe(true);
        expect(titleLogo[y]?.[x]).not.toBe(".");
        expect(y < 30 && x >= 70 && x <= 124).toBe(false);
      }
    }
  });
  test("the gold face rests between sweeps", () => {
    expect(logoOverlay(sheenPeriod - 1).some((p) => "yor".includes(titleLogo[p.y]?.[p.x] ?? "."))).toBe(false);
  });
  test("the light on the lower trim runs left to right independently of the lettering", () => {
    expect(pulseX(10)).toBeLessThan(pulseX(40));
    expect(pulseX(10 + pulsePeriod)).toBe(pulseX(10));
  });
  test("the wing highlights spread outwards in pairs", () => {
    const wing = logoOverlay(12).filter((p) => p.y < 30);
    expect(wing.some((p) => p.x < 70)).toBe(true);
    expect(wing.some((p) => p.x > 124)).toBe(true);
  });
  test("sky glints twinkle behind the logo", () => {
    expect(backLights(0)).not.toEqual(backLights(30));
  });
});

const ballLeft = (t: number): number =>
  Math.min(
    ...controlOverlay(t)
      .filter((p) => p.y < 19 && p.colour === sweetie.r)
      .map((p) => p.x),
  );
const flash = (t: number, x: number): boolean =>
  controlOverlay(t).some((p) => p.y === 25 && p.x === x && p.colour === sweetie.w);

describe("the moving controls", () => {
  test("the ball moves left, then right, and returns to rest", () => {
    expect(ballLeft(28)).toBeLessThan(ballLeft(60));
    expect(controlOverlay(88)).toEqual([]);
    expect(controlOverlay(35)).toEqual(controlOverlay(35 + controlPeriod));
  });
  test("the two caps depress separately and the stars pulse", () => {
    expect([flash(30, 102), flash(30, 113)]).toEqual([true, false]);
    expect([flash(70, 102), flash(70, 113)]).toEqual([false, true]);
    expect(controlOverlay(12).filter((p) => p.x === 19).length).toBeGreaterThan(10);
  });
});
