// Drawing for the title scene: the title menu and its New game check, the
// intro, and the pause and controls panels drawn over the hub. Everything is
// pixel art: font.png (src/ui/glyphs.ts) and title-logo.png (src/ui/titleArt.ts).

import { imageArcade, imageTitleLogo } from "../engine/assets.ts";
import type { Surface } from "../engine/surface.ts";
import { sweetie } from "../ui/sweetie16.ts";
import { blinkOn } from "../ui/blink.ts";
import { siteAddress } from "../ui/notice.ts";
import {
  dim,
  dimColour,
  drawMenuItems,
  drawPausePanel,
  drawStackedControls,
  drawControlsPanel,
  standardControls,
} from "../ui/menu.ts";
import { drawPanel, drawTextCentered, textHeight } from "../ui/text.ts";
import { backLights, controlOverlay, logoOverlay } from "./logo.ts";
import type { Title } from "./title.ts";

/** Size of the title screens: the hub's, so nothing jumps when play starts. */
export const screenWidth = 192;
export const screenHeight = 176;
const background = "#1a1c2c";
const centre = screenWidth / 2;

export const introLines = [
  "PLAY GAMES TO WIN TICKETS.",
  "SPEND TICKETS TO EARN PRIZES.",
  "USE PRIZES TO BEAT HIGH SCORES.",
  "BEAT ALL HIGH SCORES TO WIN!",
] as const;

export const confirmLines = ["START A NEW GAME?", "THIS DELETES YOUR", "SAVED GAME."] as const;

export function draw(screen: Surface, t: Title): void {
  switch (t.phase) {
    case "menu":
      drawMenu(screen, t);
      return;
    case "confirm":
      drawConfirm(screen, t);
      return;
    case "intro":
      drawIntro(screen, t);
      return;
    case "playing":
      t.hostedGame().draw(screen);
      return;
    case "paused":
      t.hostedGame().draw(screen);
      dimHub(screen);
      drawPausePanel(screen, t.items(), t.cursor, t.tick, centre, 56);
      return;
    case "controls":
      t.hostedGame().draw(screen);
      dimHub(screen);
      drawControlsPanel(screen, standardControls, 4, 30);
  }
}

function fillBackground(screen: Surface): void {
  screen.fillRect(0, 0, screenWidth, screenHeight, background);
}

/** The title logo with its animation on `tick` (src/title/logo.ts), its top-left at (left, top), the back lights behind it. */
function drawLogo(screen: Surface, left: number, top: number, tick: number): void {
  for (const p of backLights(tick)) screen.fillRect(p.x, p.y, 1, 1, p.colour);
  screen.draw(imageTitleLogo, left, top);
  for (const p of [...logoOverlay(tick), ...controlOverlay(tick)])
    screen.fillRect(left + p.x, top + p.y, 1, 1, p.colour);
}

/** Pixels between the screen's edge and the logo above, the site address below. */
const margin = 8;
/** Top of the tagline, under the logo. */
const taglineTop = margin + imageTitleLogo.h + 6;
/** The site address along the bottom margin. */
const footerTop = screenHeight - margin - textHeight;
/** The panel the menu sits in: sized for the longest menu, centred between the tagline and the site address. */
const menuPanelW = 112;
const menuPanelH = 44;
const menuPanelTop = Math.trunc((taglineTop + textHeight + footerTop - menuPanelH) / 2);
/** Pixels from one menu item's top to the next (drawMenuItems). */
const menuRow = 12;

/** The title sits above a moving grid. Leave the text rows on dark ground. */
function drawHorizon(screen: Surface, tick: number): void {
  const horizon = 116;
  const height = 40;
  for (const side of [-1, 1]) {
    for (let j = 0; j < 6; j++) {
      const w = 6;
      const x = side === 1 ? screenWidth - w * (j + 1) : w * j;
      const h = 6 + ((j * 7 + (side === 1 ? 9 : 0)) % 13);
      screen.fillRect(x, horizon - h, w - 1, h, sweetie.n);
      for (let y = horizon - h + 2; y < horizon - 1; y += 4) {
        if ((x + y) % 3 === 0) screen.fillRect(x + 2, y, 1, 1, sweetie.B);
      }
    }
  }
  screen.fillRect(0, horizon, screenWidth, 1, sweetie.B);
  screen.fillRect(0, horizon + 1, screenWidth, 1, sweetie.b);
  for (let dy = 2; dy < height; dy++) {
    const pitch = 8 + dy;
    for (let x = pitch; x < centre; x += pitch) {
      screen.fillRect(centre + x, horizon + dy, 1, 1, sweetie.n);
      screen.fillRect(centre - x, horizon + dy, 1, 1, sweetie.n);
    }
  }
  for (let i = 0; i < 5; i++) {
    const t = (i + (tick % 50) / 50) / 5;
    screen.fillRect(0, horizon + 2 + Math.trunc((height - 3) * t * t), screenWidth, 1, sweetie.n);
  }
}

/**
 * The logo at the top margin, the tagline under it, the title menu with
 * `cursor` selected centred in its panel, and the site address on the
 * bottom margin. Everything has a fixed place, so Continue appearing moves
 * nothing but the items in the panel.
 */
function drawMenuBody(screen: Surface, t: Title, cursor: number): void {
  fillBackground(screen);
  drawHorizon(screen, t.tick);
  const items = t.menuItems();
  drawLogo(screen, centre - Math.trunc(imageTitleLogo.w / 2), margin, t.tick);
  drawTextCentered(screen, "GAMES WITHIN A GAME", centre, taglineTop, "blue");
  drawPanel(screen, centre - menuPanelW / 2, menuPanelTop, menuPanelW, menuPanelH);
  const menuHeight = (items.length - 1) * menuRow + textHeight;
  drawMenuItems(screen, items, cursor, menuPanelTop + Math.trunc((menuPanelH - menuHeight) / 2), t.tick, centre);
  drawTextCentered(screen, siteAddress, centre, footerTop, "grey");
}

function drawMenu(screen: Surface, t: Title): void {
  drawMenuBody(screen, t, t.cursor);
}

/** "Start a new game?" in a panel over the dimmed title menu. */
function drawConfirm(screen: Surface, t: Title): void {
  drawMenuBody(screen, t, t.menuCursor);
  screen.fillPremul(0, 0, screenWidth, screenHeight, dimColour);
  const w = 152;
  const h = 76;
  const x = centre - w / 2;
  const y = (screenHeight - h) / 2;
  drawPanel(screen, x, y, w, h);
  confirmLines.forEach((line, i) => {
    drawTextCentered(screen, line, centre, y + 8 + i * 10, i === 0 ? "yellow" : "white");
  });
  drawMenuItems(screen, t.items(), t.cursor, y + 44, t.tick, centre);
}

/** Top of the intro's INTERACT TO START prompt. */
export const introPromptTop = 156;

function drawIntro(screen: Surface, t: Title): void {
  fillBackground(screen);
  drawTextCentered(screen, "HOW TO PLAY", centre, 10, "yellow");
  introLines.forEach((line, i) => {
    drawTextCentered(screen, line, centre, 24 + i * 10, "white");
  });
  drawStackedControls(screen, standardControls, centre, 86);
  if (blinkOn(t.tick)) drawTextCentered(screen, "INTERACT TO START", centre, introPromptTop, "yellow");
}

/** The Game's margin around the hub image, which stays transparent. */
const hubMargin = (screenWidth - imageArcade.w) / 2;

/** Darken the hub image behind a panel. */
function dimHub(screen: Surface): void {
  dim(screen, hubMargin, hubMargin, imageArcade.w, imageArcade.h);
}
