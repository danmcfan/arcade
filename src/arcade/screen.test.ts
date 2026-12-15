import { drawMarquees } from "./marquee.ts";
import { newState } from "./state.ts";
import { stubSurface } from "../engine/fakeCanvas.testutil.ts";
import { describe, expect, test } from "bun:test";
import { powerFrames } from "../ui/hubArt.ts";
import { newScreen, screenFrame, updateScreen, type Screen } from "./screen.ts";

/** The frame names a screen shows over `ticks` ticks of `on`. */
function play(s: Screen, on: boolean, ticks: number): (string | null)[] {
  const shown: (string | null)[] = [];
  for (let t = 0; t < ticks; t++) {
    updateScreen(s, on);
    const frame = screenFrame(s);
    shown.push(frame === null ? null : (powerFrames[frame]?.name ?? "?"));
  }
  return shown;
}

describe("cabinet lighting", () => {
  test("starts dark", () => {
    expect(screenFrame(newScreen())).toBeNull();
    expect(play(newScreen(), false, 3)).toEqual([null, null, null]);
  });

  test("switching on: light travels from the marquee to the base, then holds", () => {
    const shown = play(newScreen(), true, 30);
    expect([...new Set(shown)]).toEqual(["pilot", "upper", "middle", "lower", "controls", "skirt", "bright", "on"]);
    expect(shown.indexOf("on")).toBe(15);
    expect(shown.slice(15).every((f) => f === "on")).toBe(true);
  });

  test("switching off: the rails dim from bottom to top", () => {
    const s = newScreen();
    play(s, true, 30);
    const shown = play(s, false, 12);
    expect([...new Set(shown)]).toEqual(["fade", "offControls", "offLower", "offMiddle", "offUpper", "offPilot", null]);
    expect(shown.indexOf(null)).toBe(10);
  });

  test("turning back mid-way starts the switch over", () => {
    const s = newScreen();
    play(s, true, 5);
    expect(play(s, false, 1)).toEqual(["fade"]);
    expect(play(s, true, 1)).toEqual(["pilot"]);
  });
});

test("stamp and crown decorations always leave the glass clear", () => {
  const room = newState(() => {
    throw new Error("the light test starts no games");
  });
  const surface = stubSurface({
    fillRect(x, y, w, h) {
      for (const { rect } of room.machines) {
        expect(x + w <= rect.x + 4 || x >= rect.x + 12 || y + h <= rect.y + 7 || y >= rect.y + 12).toBe(true);
      }
    },
  });
  for (const m of room.machines) {
    room.wallet.stamp(m.name);
    for (const tick of [0, 7, 19, 45]) drawMarquees(surface, room, tick, 0);
  }
});
