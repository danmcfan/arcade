// Build the UI pixel art from its ASCII source in src/ui/glyphs.ts:
//
//   bun run art      # writes src/assets/images/font.png, title-logo.png, marquees.png, portraits.png, icons.png, ticker.png, panel.png, cards.png, employee.png, change-machine.png, prizes.png, win.png, arcade.png, screens.png, player.png, hud.png and the retitled title cards
//
// font.png is one band of glyphs per ink colour (`inkOrder`), each band
// `bandRows` rows of `sheetColumns` cells. icons.png is the menu icons from
// src/ui/icons.ts. ticker.png is the hub scoreboard's lit letters from
// src/ui/tickerArt.ts, panel.png and cards.png the menu panel and prize
// counter card frames from src/ui/panelArt.ts, employee.png the prize desk's employee from
// src/ui/employeeArt.ts, change-machine.png the hub's change machine from
// src/ui/changeMachineArt.ts, prizes.png the hub's prize decorations from
// src/ui/prizeArt.ts, win.png the arcade win's cake, trophy, balloons and
// confetti from src/ui/winArt.ts. arcade.png is the hub room with its cabinets, scoreboard
// and prize desk (src/ui/hubArt.ts), screens.png the cabinet lights
// switching on and off, and player.png the player's sprite sheet
// (src/ui/playerArt.ts), hud.png the HUDs' thick labels (src/ui/hudArt.ts). Each of `titleCards` is its title card (the source of
// its cabinet's marquee lettering, scripts/gen-cabinets.ts) with the top line
// of lettering replaced by `text`. gen-art.test.ts fails when the committed
// PNGs no longer match the source.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import {
  bandRows,
  cell,
  charset,
  fontSheetHeight,
  fontSheetWidth,
  glyphs,
  inkOrder,
  inks,
  sheetColumns,
  titleCards,
  titleRows,
} from "../src/ui/glyphs.ts";
import { newMachines } from "../src/arcade/machine.ts";
import {
  changeMachine,
  changeMachineHeight,
  changeMachineSign,
  changeMachineSweeps,
  changeMachineWidth,
} from "../src/ui/changeMachineArt.ts";
import { employeeHalf } from "../src/ui/employeeArt.ts";
import { powerSheetRows, roomRows, type CabinetPlace } from "../src/ui/hubArt.ts";
import { playerSheetRows } from "../src/ui/playerArt.ts";
import {
  greyLetters,
  mirroredPrizes,
  prizeArt,
  prizeGreyY,
  prizeRects,
  prizeSheetHeight,
  prizeSheetWidth,
} from "../src/ui/prizeArt.ts";
import { hudSheetRows, hudSheetWidth } from "../src/ui/hudArt.ts";
import {
  confettiFrames,
  confettiLetters,
  confettiSheetY,
  confettiSize,
  winArt,
  winRects,
  winSheetHeight,
  winSheetWidth,
} from "../src/ui/winArt.ts";
import { iconRects, icons, iconSheetHeight, iconSheetWidth } from "../src/ui/icons.ts";
import { cardArt, cardRects, cardSheetHeight, cardSheetWidth, panelFrame } from "../src/ui/panelArt.ts";
import { sweetie } from "../src/ui/sweetie16.ts";
import { tickerSheetRows } from "../src/ui/tickerArt.ts";
import {
  portraitIndex,
  portraitSize,
  brassMonkeyPortrait,
  fireflyPortrait,
  sweetSamPortrait,
} from "../src/ui/portraitArt.ts";
import {
  brassMonkeyMarquee,
  sweetSamMarquee,
  fireflyMarquee,
  marqueeWidth,
  marqueeHeight,
} from "../src/ui/marqueeArt.ts";
import { titleLogoHeight, titleLogoWidth, titleLogo } from "../src/ui/titleArt.ts";
import { repoRoot } from "./repo-root.ts";
import { imageOutput, type ImageOutput } from "./image-outputs.ts";
import { blank, mirrorX, outline, paint, plot, recolour, toPng } from "./pixel-art.ts";

function own<T extends object>(o: T, key: PropertyKey): key is keyof T {
  return Object.hasOwn(o, key);
}

/** Plots every `#` of `rows` at (ox, oy), each row in `colour(y)`. */
function plotLit(png: PNG, rows: readonly string[], ox: number, oy: number, colour: (y: number) => string): void {
  rows.forEach((row, y) => {
    row.split("").forEach((px, x) => {
      if (px === "#") plot(png, ox + x, oy + y, colour(y));
    });
  });
}

function glyphRows<K extends string>(table: Partial<Record<K, readonly string[]>>, ch: K): readonly string[] {
  const rows = table[ch];
  if (rows === undefined) throw new Error(`no glyph for ${JSON.stringify(ch)}`);
  return rows;
}

export function renderFont(): PNG {
  const png = blank(fontSheetWidth, fontSheetHeight);
  inkOrder.forEach((ink, band) => {
    charset.forEach((ch, i) => {
      const ox = (i % sheetColumns) * cell;
      const oy = (band * bandRows + Math.trunc(i / sheetColumns)) * cell;
      plotLit(png, glyphRows(glyphs, ch), ox, oy, () => inks[ink]);
    });
  });
  return png;
}

/** The menu portraits, one tile per cabinet. */
export function renderPortraits(): PNG {
  const sheet = blank(portraitSize * 3, portraitSize);
  paint(sheet, brassMonkeyPortrait, sweetie, portraitIndex.brassMonkey * portraitSize, 0);
  paint(sheet, sweetSamPortrait, sweetie, portraitIndex.sweetSam * portraitSize, 0);
  paint(sheet, fireflyPortrait, sweetie, portraitIndex.firefly * portraitSize, 0);
  return sheet;
}

/** The three title marks use the same order as the character strip. */
export function renderMarquees(): PNG {
  const sheet = blank(marqueeWidth, marqueeHeight * 3);
  paint(sheet, brassMonkeyMarquee, sweetie, 0, portraitIndex.brassMonkey * marqueeHeight);
  paint(sheet, sweetSamMarquee, sweetie, 0, portraitIndex.sweetSam * marqueeHeight);
  paint(sheet, fireflyMarquee, sweetie, 0, portraitIndex.firefly * marqueeHeight);
  return sheet;
}

export function renderTitleLogo(): PNG {
  const png = blank(titleLogoWidth, titleLogoHeight);
  paint(png, titleLogo, sweetie, 0, 0);
  return png;
}

export function renderIcons(): PNG {
  const png = blank(iconSheetWidth, iconSheetHeight);
  for (const [name, rows] of Object.entries(icons)) {
    if (!own(iconRects, name)) throw new Error(`icon ${name} has no sheet rect`);
    paint(png, rows, sweetie, iconRects[name].x, 0);
  }
  return png;
}

export function renderPanel(): PNG {
  return toPng(panelFrame);
}

export function renderCards(): PNG {
  const png = blank(cardSheetWidth, cardSheetHeight);
  for (const [look, rows] of Object.entries(cardArt)) {
    if (!own(cardRects, look)) throw new Error(`card ${look} has no sheet rect`);
    paint(png, rows, sweetie, cardRects[look].x, 0);
  }
  return png;
}

export function renderPrizes(): PNG {
  const png = blank(prizeSheetWidth, prizeSheetHeight);
  for (const [id, rows] of Object.entries(prizeArt)) {
    if (!own(prizeRects, id)) throw new Error(`prize ${id} has no sheet rect`);
    const placed = mirroredPrizes.has(id) ? mirrorX(rows) : rows;
    paint(png, placed, sweetie, prizeRects[id].x, 0);
    paint(png, recolour(placed, greyLetters), sweetie, prizeRects[id].x, prizeGreyY);
  }
  return png;
}

/** The arcade win's pieces in a row, and under them a row of confetti frames per colour. */
export function renderWin(): PNG {
  const png = blank(winSheetWidth, winSheetHeight);
  for (const [piece, rows] of Object.entries(winArt)) {
    if (!own(winRects, piece)) throw new Error(`win piece ${piece} has no sheet rect`);
    paint(png, rows, sweetie, winRects[piece].x, 0);
  }
  confettiLetters.forEach((letter, row) => {
    confettiFrames.forEach((frame, f) => {
      paint(png, recolour(frame, { w: letter }), sweetie, f * confettiSize, confettiSheetY + row * confettiSize);
    });
  });
  return png;
}

export function renderTicker(): PNG {
  return toPng(tickerSheetRows());
}

/** The employee: their drawn half, mirrored and outlined. */
export function employeeRows(): string[] {
  return outline(mirrorX(employeeHalf));
}

export function renderEmployee(): PNG {
  return toPng(employeeRows());
}

/** One frame of the change machine's twinkle: `rest` with the sign's green lit lime along the diagonals `sweep` and `sweep + 1`. */
export function changeMachineFrame(rest: readonly string[], sweep: number | null): string[] {
  const { x: left, y: top, w, h } = changeMachineSign;
  return rest.map((row, y) =>
    row
      .split("")
      .map((c, x) => {
        const inSign = x >= left && x < left + w && y >= top && y < top + h;
        const lit = sweep !== null && (x + y === sweep || x + y === sweep + 1);
        return inSign && lit && c === "G" ? "g" : c;
      })
      .join(""),
  );
}

/** Every frame of the change machine's twinkle, in order. */
export function changeMachineFrames(rest: readonly string[] = changeMachine): string[][] {
  return changeMachineSweeps.map((sweep) => changeMachineFrame(rest, sweep));
}

/** The twinkle's frames left to right, one 16x32 cell each. */
export function changeMachineSheetRows(): string[] {
  const frames = changeMachineFrames();
  return Array.from({ length: changeMachineHeight }, (_, y) => frames.map((f) => f[y] ?? "").join(""));
}

export function renderChangeMachine(): PNG {
  return toPng(changeMachineSheetRows());
}

/** Where the hub's machines stand, in their order. */
export function hubCabinets(): CabinetPlace[] {
  const machines = newMachines(() => {
    throw new Error("the room art builds no software");
  });
  return machines.map((m) => ({ title: m.title, rect: m.rect }));
}

/** The hub room, its cabinets where the hub's machines stand. */
export function hubRoomRows(): string[] {
  return roomRows(hubCabinets());
}

export function renderRoom(): PNG {
  return toPng(hubRoomRows());
}

/** The hub's cabinets switching on and off, one row per machine. */
export function hubPowerRows(): string[] {
  return powerSheetRows(hubCabinets());
}

export function renderScreens(): PNG {
  return toPng(hubPowerRows());
}

export function renderPlayer(): PNG {
  return toPng(playerSheetRows());
}

/** Title cards letter their name on rows 5..19; nothing else sits above row 21. */
const titleTop = 5;
const titleClearRows = 21;

const titleCardsDir = "art/title-cards";

export function renderTitleCard(card: (typeof titleCards)[number]): PNG {
  const png = PNG.sync.read(readFileSync(join(repoRoot, titleCardsDir, card.file)));
  png.data.fill(0, 0, titleClearRows * png.width * 4);
  const rows = titleRows(card.text);
  const left = Math.trunc((png.width - (rows[0]?.length ?? 0)) / 2);
  plotLit(png, rows, left, titleTop, () => card.color);
  return png;
}

const imagesDir = "src/assets/images";

/** Every generated UI image: its file, its size and how to draw it. Title cards are 160×144. */
export const uiArtFiles: readonly ImageOutput[] = [
  imageOutput(join(imagesDir, "font.png"), fontSheetWidth, fontSheetHeight, renderFont),
  imageOutput(join(imagesDir, "marquees.png"), marqueeWidth, marqueeHeight * 3, renderMarquees),
  imageOutput(join(imagesDir, "portraits.png"), portraitSize * 3, portraitSize, renderPortraits),
  imageOutput(join(imagesDir, "title-logo.png"), titleLogoWidth, titleLogoHeight, renderTitleLogo),
  imageOutput(join(imagesDir, "icons.png"), iconSheetWidth, iconSheetHeight, renderIcons),
  imageOutput(join(imagesDir, "ticker.png"), tickerSheetRows()[0]?.length ?? 0, tickerSheetRows().length, renderTicker),
  imageOutput(join(imagesDir, "panel.png"), panelFrame[0]?.length ?? 0, panelFrame.length, renderPanel),
  imageOutput(join(imagesDir, "cards.png"), cardSheetWidth, cardSheetHeight, renderCards),
  imageOutput(join(imagesDir, "employee.png"), 16, 24, renderEmployee),
  imageOutput(
    join(imagesDir, "change-machine.png"),
    changeMachineWidth * changeMachineSweeps.length,
    changeMachineHeight,
    renderChangeMachine,
  ),
  imageOutput(join(imagesDir, "prizes.png"), prizeSheetWidth, prizeSheetHeight, renderPrizes),
  imageOutput(join(imagesDir, "win.png"), winSheetWidth, winSheetHeight, renderWin),
  imageOutput(join(imagesDir, "arcade.png"), 160, 144, renderRoom),
  imageOutput(join(imagesDir, "screens.png"), 392, 108, renderScreens),
  imageOutput(join(imagesDir, "player.png"), 64, 96, renderPlayer),
  imageOutput(join(imagesDir, "hud.png"), hudSheetWidth, hudSheetRows.length, () => toPng(hudSheetRows)),
  ...titleCards.map((card) => imageOutput(join(titleCardsDir, card.file), 160, 144, () => renderTitleCard(card))),
];
