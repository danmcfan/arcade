import { describe, expect, test } from "bun:test";
import { glyphHeight, glyphs, inks, titleLetters } from "../src/ui/glyphs.ts";
import {
  changeMachine,
  changeMachineHeight,
  changeMachineSign,
  changeMachineSweeps,
  changeMachineWidth,
} from "../src/ui/changeMachineArt.ts";
import { employeeHalf, employeeHeight, employeeWidth } from "../src/ui/employeeArt.ts";
import { deskRows } from "../src/ui/deskArt.ts";
import { deskRect } from "../src/arcade/desk.ts";
import { tickerGlyphHeight, tickerGlyphs, tickerSheetRows } from "../src/ui/tickerArt.ts";
import { icons } from "../src/ui/icons.ts";
import { bonusLabelArt, hudSheetRows, hudSheetWidth, loopLabelArt } from "../src/ui/hudArt.ts";
import { cardArt, cardCorner, panelCorner, panelFrame } from "../src/ui/panelArt.ts";
import {
  cabinetArt,
  carpetTile,
  powerFrameHeight,
  powerCabinetX,
  powerFrames,
  powerFrameWidth,
  roomHeight,
  roomWidth,
} from "../src/ui/hubArt.ts";
import {
  playerFrameHeight,
  playerFrames,
  playerFramesFor,
  playerFrameWidth,
  playerSheetRows,
  right,
  sheetOrder,
  up,
  down,
} from "../src/ui/playerArt.ts";
import { newPlayer } from "../src/arcade/entity.ts";
import { images } from "../src/engine/assets.ts";
import { prizeArt } from "../src/ui/prizeArt.ts";
import { sweetie } from "../src/ui/sweetie16.ts";
import { prizes } from "../src/arcade/prizes.ts";
import {
  changeMachineFrame,
  changeMachineFrames,
  changeMachineSheetRows,
  employeeRows,
  hubPowerRows,
  hubCabinets,
  hubRoomRows,
} from "./gen-ui-art.ts";
import { checkRows } from "./pixel-art.ts";
import { confettiFrames, confettiSize, winArt } from "../src/ui/winArt.ts";
import {
  brassMonkeyMarquee,
  fireflyMarquee,
  sweetSamMarquee,
  marqueeHeight,
  marqueeWidth,
} from "../src/ui/marqueeArt.ts";
import { titleLogo, titleLogoWidth, titleLogoHeight } from "../src/ui/titleArt.ts";
import {
  brassMonkeyPortrait,
  fireflyPortrait,
  sweetSamPortrait,
  portraitIndex,
  portraitSize,
} from "../src/ui/portraitArt.ts";

describe("UI art source", () => {
  test("every glyph is 7 rows of one width, made of # and .", () => {
    for (const [ch, rows] of Object.entries(glyphs))
      checkRows(`glyph "${ch}"`, rows, { h: glyphHeight }, { "#": inks.white });
  });

  test("BONUS and LOOP are white thick letters on 8 px tiles, and hud.png holds them under the score labels", () => {
    checkRows("BONUS", bonusLabelArt, { w: 40, h: 7 });
    checkRows("LOOP", loopLabelArt, { w: 32, h: 7 });
    // L is an upright with a foot, as wide as the labels' E.
    expect(loopLabelArt.map((r) => r.slice(0, 7))).toEqual([
      "ww.....",
      "ww.....",
      "ww.....",
      "ww.....",
      "ww.....",
      "ww.....",
      "wwwwww.",
    ]);
    checkRows("hud", hudSheetRows, { w: hudSheetWidth, h: 24 });
    expect(hudSheetRows[8]?.startsWith("wwwwww...")).toBe(true);
  });

  test("the arcade win's pieces and confetti frames are Sweetie 16 rows", () => {
    for (const [piece, rows] of Object.entries(winArt)) checkRows(piece, rows);
    confettiFrames.forEach((frame, i) => {
      checkRows(`confetti frame ${i}`, frame, { w: confettiSize, h: confettiSize });
    });
  });

  test("every icon is rows of one width, in Sweetie 16 letters and .", () => {
    for (const [name, rows] of Object.entries(icons)) checkRows(name, rows);
  });

  test("the panel and card frames are Sweetie 16 rows with a middle between their corners", () => {
    checkRows("panelFrame", panelFrame, { w: panelFrame.length });
    expect(panelFrame.length).toBeGreaterThan(2 * panelCorner);
    for (const [look, rows] of Object.entries(cardArt)) {
      checkRows(`card ${look}`, rows);
      expect(Math.min(rows.length, rows[0]?.length ?? 0)).toBeGreaterThan(2 * cardCorner);
    }
  });

  test("every scoreboard glyph is 5 rows of one width, made of # and .", () => {
    for (const [ch, rows] of Object.entries(tickerGlyphs))
      checkRows(`ticker glyph "${ch}"`, rows, { h: tickerGlyphHeight }, { "#": sweetie.w });
    const sheet = tickerSheetRows();
    expect([sheet[0]?.length, sheet.length]).toEqual([images.ticker.width, images.ticker.height]);
  });

  test("the change machine is a 16x32 frame at rest, and its twinkle a sheet of one frame per sweep", () => {
    checkRows("change machine", changeMachine, { w: changeMachineWidth, h: changeMachineHeight });
    const frames = changeMachineFrames();
    frames.forEach((f, i) => {
      checkRows(`change machine frame ${i}`, f, { w: changeMachineWidth, h: changeMachineHeight });
    });
    const sheet = changeMachineSheetRows();
    checkRows("change machine sheet", sheet, {
      w: changeMachineWidth * changeMachineSweeps.length,
      h: changeMachineHeight,
    });
    expect([sheet[0]?.length, sheet.length]).toEqual([images.changeMachine.width, images.changeMachine.height]);
  });

  test("a twinkle frame lights only the sign's green, lime, along its two diagonals", () => {
    expect(changeMachineFrame(changeMachine, null)).toEqual([...changeMachine]);
    const lit = changeMachineFrame(changeMachine, 22);
    lit.forEach((row, y) => {
      row.split("").forEach((c, x) => {
        const was = changeMachine[y]?.[x];
        if (c === was) return;
        expect([was, c, x + y === 22 || x + y === 23]).toEqual(["G", "g", true]);
        expect(y >= changeMachineSign.y && y < changeMachineSign.y + changeMachineSign.h).toBe(true);
      });
    });
    expect(lit).not.toEqual([...changeMachine]);
  });

  test("the employee is one frame in the player's 16x24 box, in Sweetie 16 letters and .", () => {
    checkRows("employee half", employeeHalf, { w: employeeWidth / 2, h: employeeHeight });
    checkRows("employee", employeeRows(), { w: employeeWidth, h: employeeHeight });
    expect([employeeWidth, employeeHeight]).toEqual([images.employee.width, images.employee.height]);
  });

  test("the hub room is the hub image's size, in Sweetie 16 letters", () => {
    expect([roomWidth, roomHeight]).toEqual([images.arcade.width, images.arcade.height]);
    checkRows("room", hubRoomRows(), { w: roomWidth, h: roomHeight });
    checkRows("carpet tile", carpetTile, { w: 16, h: 16 });
    checkRows("desk", deskRows, { w: deskRect.w, h: deskRect.h });
    // The cabinet template's slots: `1` to `4` its colours; `k` and `w` are fixed.
    checkRows("cabinet", cabinetArt, {}, { k: sweetie.k, w: sweetie.w, 1: "", 2: "", 3: "", 4: "" });
  });

  test("screens.png is a row of power frames per cabinet, in Sweetie 16 letters and .", () => {
    const sheet = hubPowerRows();
    checkRows("screens", sheet, { w: powerFrames.length * powerFrameWidth, h: 3 * powerFrameHeight });
    expect([sheet[0]?.length, sheet.length]).toEqual([images.screens.width, images.screens.height]);
  });

  test("cabinet glass stays black through every rail animation frame", () => {
    const sheet = hubPowerRows();
    const room = hubRoomRows();
    hubCabinets().forEach(({ rect }, i) => {
      for (let y = 7; y < 12; y++) {
        expect(room[rect.y + y]?.slice(rect.x + 4, rect.x + 12)).toBe("kkkkkkkk");
        for (let j = 0; j < powerFrames.length; j++) {
          const x = j * powerFrameWidth + powerCabinetX + 4;
          expect(sheet[i * powerFrameHeight + y]?.slice(x, x + 8)).toBe("........");
        }
      }
    });
  });

  test("every player frame is the player's 16x24 box, in Sweetie 16 letters and .", () => {
    const p = newPlayer();
    expect([playerFrameWidth, playerFrameHeight, playerFrames]).toEqual([p.width, p.height, p.frameTotal]);
    // Sheet rows follow the player's frameDirection.
    expect(sheetOrder.map((d) => p.frameDirection[d])).toEqual([0, 1, 2, 3]);
    for (const [name, facing] of Object.entries({ up, down, right }))
      for (const [i, frame] of facing.entries())
        checkRows(`player ${name} ${i}`, frame, { w: playerFrameWidth, h: playerFrameHeight });
    for (const dir of sheetOrder) {
      for (const [i, frame] of playerFramesFor(dir).entries())
        checkRows(`player ${dir} ${i}`, frame, { w: playerFrameWidth, h: playerFrameHeight });
    }
    const sheet = playerSheetRows();
    expect([sheet[0]?.length, sheet.length]).toEqual([images.player.width, images.player.height]);
  });

  test("every prize decoration is rows of one width, in Sweetie 16 letters and ., and every prize has one", () => {
    expect(Object.keys(prizeArt).toSorted()).toEqual(prizes.map((p) => p.id).toSorted());
    for (const [id, rows] of Object.entries(prizeArt)) checkRows(id, rows);
  });

  test("the joystick marquee fits its native frame with six separated letter tops", () => {
    checkRows("title logo", titleLogo, { w: titleLogoWidth, h: titleLogoHeight });
    const tops = titleLogo[38]?.match(/[wyor]+/gu) ?? [];
    expect(tops).toHaveLength(6);
    expect(tops.every((top) => top.length >= 20)).toBe(true);
    expect(titleLogo.every((row) => row.startsWith("....") && row.endsWith("...."))).toBe(true);
  });

  test("all three title marks fit the cabinet strip with a clear edge", () => {
    for (const [name, rows] of Object.entries({ brassMonkeyMarquee, sweetSamMarquee, fireflyMarquee })) {
      checkRows(name, rows, { w: marqueeWidth, h: marqueeHeight });
      expect(rows.every((row) => row.startsWith(".") && row.endsWith("."))).toBe(true);
    }
    expect([images.marquees.width, images.marquees.height]).toEqual([marqueeWidth, marqueeHeight * 3]);
  });

  test("each cabinet portrait has its own tile in the strip", () => {
    const portraits = { brassMonkeyPortrait, sweetSamPortrait, fireflyPortrait };
    for (const [name, rows] of Object.entries(portraits)) {
      checkRows(name, rows, { w: portraitSize, h: portraitSize });
      expect(rows.some((row) => row.includes("w"))).toBe(true);
    }
    expect(Object.values(portraitIndex).toSorted((a, b) => a - b)).toEqual([0, 1, 2]);
    expect([images.portraits.width, images.portraits.height]).toEqual([3 * portraitSize, portraitSize]);
  });

  test("every title letter is 11x15 (the space only sets a width)", () => {
    for (const [ch, rows] of Object.entries(titleLetters)) {
      if (ch === " ") continue;
      expect({ ch, rows: rows.length, widths: [...new Set(rows.map((r) => r.length))] }).toEqual({
        ch,
        rows: 15,
        widths: [11],
      });
    }
  });
});
