// What the Game draws over a frozen minigame (the minigame pause menu, its
// controls panel, and the payout) or over the hub (the prize counter menu).
// They look like the hub pause menu (shared pieces in src/ui/menu.ts),
// centred on the minigame's playfield; the prize counter menu fills the hub's playfield
// under the scoreboard, inside the 160x144 frame (#72).

import { sweetie } from "../ui/sweetie16.ts";
import { prize, type PrizeId } from "../arcade/prizes.ts";
import type { Wallet } from "../arcade/wallet.ts";
import { portraitSize, portraitIndex } from "../ui/portraitArt.ts";
import { imageCards, imagePortraits } from "../engine/assets.ts";
import { sub } from "../engine/image.ts";
import type { Surface } from "../engine/surface.ts";
import { drawNineSlice } from "../ui/nineSlice.ts";
import { cardCorner, cardRects, type CardLook } from "../ui/panelArt.ts";
import { drawTickerTextCentered } from "../arcade/ticker.ts";
import type { TickerInk } from "../ui/tickerArt.ts";
import { cardHeight, cardPriceY, cardTop, cardWidth, counterLayout, pictureHeight } from "./counterLayout.ts";
import {
  controlsPanelHeight,
  controlsPanelWidth,
  dim,
  drawControlsPanel,
  arrowOffset,
  drawPausePanel,
  pausePanelHeight,
  pauseNote,
} from "../ui/menu.ts";
import { drawReels } from "../ui/reelText.ts";
import { drawHeading, drawKey, drawPanel, drawText, drawTextCentered, textHeight, textWidth } from "../ui/text.ts";
import type { Menu, MenuItem } from "./menu.ts";
import { closeCursor, shelf } from "./menus.ts";
import { minigame } from "./minigames.ts";
import type { Payout } from "./payout.ts";
import type { GameMenu } from "./snapshot.ts";
import type { SoftwareName } from "./software.ts";

export interface MenuOverlay {
  menu: GameMenu;
  wallet?: Wallet;
  purchase?: { id: PrizeId; age: number } | null;
  /** The minigame under the menu; null over the hub. */
  software: SoftwareName | null;
  /** The pause or prize counter menu; null for the payout. */
  list: Menu | null;
  payout: Payout | null;
  tick: number;
  /** The part of the layout the minigame paints: dimmed, with the panel centred on it. */
  playfield: { x: number; y: number; w: number; h: number };
}

export const payoutTitle = "PAYOUT";
export const freePlayLine = "FREE PLAY: 0 TICKETS";

const payoutWidth = 188;
const payoutHeight = 144;
const cabinetInk = { brassMonkey: sweetie.g, sweetSam: sweetie.y, firefly: sweetie.c };

export function drawMenuOverlay(screen: Surface, o: MenuOverlay): void {
  const { x, y, w, h } = o.playfield;
  dim(screen, x, y, w, h);
  const centre = x + Math.trunc(w / 2);
  // Centre the portrait and panel as one unit on a cabinet screen.
  const middle = y + Math.trunc(h / 2) + (o.software === null ? 0 : portraitSize / 2);
  const drawPortraitAbovePanel = (height: number): number => {
    const top = middle - Math.trunc(height / 2);
    if (o.software !== null) {
      const sx = portraitSize * portraitIndex[o.software];
      screen.draw(
        sub(imagePortraits, sx, 0, sx + portraitSize, portraitSize),
        centre - portraitSize / 2,
        top - portraitSize,
      );
    }
    return top;
  };
  switch (o.menu) {
    case "paused": {
      if (o.list === null) return;
      const items = o.list.items();
      drawPausePanel(
        screen,
        items.map((i) => i.label),
        o.list.cursor,
        o.tick,
        centre,
        drawPortraitAbovePanel(pausePanelHeight(items.length)),
        pauseNote(items),
      );
      return;
    }
    case "controls": {
      if (o.software === null) return;
      const rows = minigame(o.software).controls;
      drawControlsPanel(
        screen,
        rows,
        centre - controlsPanelWidth / 2,
        drawPortraitAbovePanel(controlsPanelHeight(rows.length)),
      );
      return;
    }
    case "payout":
      if (o.payout !== null) drawPayout(screen, o.payout, centre, drawPortraitAbovePanel(payoutHeight), o);
      return;
    case "prizeCounter":
      if (o.list !== null) drawPrizeCounter(screen, o.list, o.tick, o.playfield, o);
  }
}

/**
 * The prize counter panel, filling `area` but for a 1-2 px border: the prize
 * shelf (a card per prize, a column per cabinet; a card is dim when the
 * player is short, checked and reading OWNED once bought, and ringed when
 * selected), CLOSE under it, and an info panel for what the
 * cursor is on. The tickets show on the scoreboard, so the panel doesn't
 * repeat them. Where each goes is `counterLayout`; the frames are
 * src/ui/panelArt.ts.
 */
function drawPrizeCounter(
  screen: Surface,
  menu: Menu,
  tick: number,
  area: { x: number; y: number; w: number; h: number },
  o: MenuOverlay,
): void {
  const { cursor } = menu;
  const items = menu.items();
  const item = (i: number): MenuItem => {
    const found = items[i];
    if (found === undefined) throw new Error(`prize counter: no item at ${i}`);
    return found;
  };
  const layout = counterLayout(area);
  const { panel } = layout;
  drawPanel(screen, panel.x, panel.y, panel.w, panel.h);

  layout.cards.forEach((card, i) => {
    const p = shelf[i];
    if (p === undefined) throw new Error(`prize shelf: no cell ${i}`);
    const it = item(i);
    const offer = cardOffer(it);
    drawCard(screen, offer, card.x, card.y);
    if (i === cursor) drawCard(screen, "cursor", card.x, card.y);
    const centre = card.x + cardWidth / 2;
    for (let j = 0; j < 3; j++) screen.fillRect(card.x + 4, card.y + 5 + j * 4, 2, 3, cabinetInk[p.software]);
    if (offer === "owned") {
      for (const [j, dy] of [2, 3, 2, 1, 0].entries())
        screen.fillRect(card.x + 31 + j, card.y + 5 + dy, 1, 2, sweetie.g);
    }
    if (p.id === o.wallet?.pinned) drawTickerTextCentered(screen, "*", "yellow", card.x + cardWidth - 7, card.y + 4);
    const picture = offer === "owned" ? p.greySprite : p.sprite;
    screen.draw(picture, centre - Math.trunc(picture.w / 2), card.y + cardTop + pictureHeight - picture.h);
    if (o.purchase?.id === p.id && o.purchase.age < 54) {
      const age = o.purchase.age;
      for (let j = 0; j < 8; j++) {
        const angle = (j * Math.PI) / 4;
        const r = ((age + (j % 2) * 8) % 26) / 26;
        screen.fillRect(
          centre + Math.round(16 * Math.cos(angle) * r),
          card.y + 9 + Math.round(8 * Math.sin(angle) * r),
          2,
          2,
          r < 0.5 ? sweetie.w : sweetie.y,
        );
      }
    }
    drawTickerTextCentered(screen, it.value ?? "", cardInks[offer], centre, card.y + cardPriceY);
  });

  drawRowItem(screen, item(closeCursor).label, layout.closeCentre, layout.rowY, cursor === closeCursor, tick);

  screen.fillRect(panel.x + 4, layout.infoTop - 2, panel.w - 8, 2 * textHeight + 6, sweetie.d);
  const selected = shelf[cursor];
  if (selected) {
    const title = minigame(selected.software).titleCard;
    drawTickerTextCentered(screen, title.text, title.ink, layout.infoLeft + 25, layout.rowY + 1);
    if (o.wallet?.owns(selected.id) === true) {
      drawTickerTextCentered(screen, "ACTIVE", "green", layout.infoLeft + 75, layout.rowY + 1);
    } else {
      drawKey(screen, "P", layout.infoLeft + 55, layout.rowY - 1);
      drawTickerTextCentered(
        screen,
        o.wallet?.pinned === selected.id ? "UNPIN" : "PIN",
        "white",
        layout.infoLeft + 82,
        layout.rowY + 1,
      );
    }
  } else
    drawTickerTextCentered(
      screen,
      "STAMPS " + (o.wallet?.stamps.length ?? 0) + " OF 3",
      "yellow",
      layout.infoLeft + 44,
      layout.rowY + 1,
    );
  const info = item(cursor);
  const price = info.value ?? "";
  drawText(screen, info.label, layout.infoLeft, layout.infoTop, "white");
  drawText(screen, price, layout.infoRight - textWidth(price), layout.infoTop, "white");
  drawText(screen, info.note ?? "", layout.infoLeft, layout.infoTop + textHeight + 2, "white");
}

/** A card frame from cards.png, at the card size. */
function drawCard(screen: Surface, look: CardLook, x: number, y: number): void {
  const r = cardRects[look];
  const frame = sub(imageCards, r.x, 0, r.x + r.w, r.h);
  drawNineSlice(screen, frame, cardCorner, x, y, cardWidth, cardHeight);
}

/** How a prize card looks: owned (inert), too dear (disabled), or for sale. */
type CardOffer = "buy" | "short" | "owned";

function cardOffer(i: MenuItem): CardOffer {
  if (i.inert === true) return "owned";
  return i.enabled ? "buy" : "short";
}

/** A card's price ink, by offer. */
export const cardInks: Readonly<Record<CardOffer, TickerInk>> = { buy: "yellow", short: "white", owned: "pale" };

/** CLOSE centred on `centre`: yellow after an arrow when selected. */
function drawRowItem(screen: Surface, label: string, centre: number, y: number, selected: boolean, tick: number): void {
  drawTextCentered(screen, label, centre, y, selected ? "yellow" : "white");
  if (selected) {
    const left = centre - Math.trunc(textWidth(label) / 2);
    drawText(screen, ">", left - 8 + arrowOffset(tick) - 1, y, "yellow");
  }
}

/** The score stays put. Only the ticket roll and the pinned prize meter advance. */
function drawPayout(screen: Surface, p: Payout, centre: number, y: number, o: MenuOverlay): void {
  const left = centre - payoutWidth / 2;
  const x = left + 12;
  const right = centre + payoutWidth / 2 - 12;
  const width = right - x;
  const w = o.wallet;
  drawPanel(screen, left, y, payoutWidth, payoutHeight);
  drawHeading(screen, payoutTitle, centre, y + 9);
  if (p.record) drawTickerTextCentered(screen, "* " + p.record + " *", "green", centre, y + 21);
  else if (o.software)
    drawTickerTextCentered(
      screen,
      minigame(o.software).titleCard.text,
      minigame(o.software).titleCard.ink,
      centre,
      y + 21,
    );
  screen.fillRect(x - 4, y + 29, width + 8, 27, sweetie.d);
  screen.fillRect(x - 4, y + 29, 1, 27, sweetie.B);
  drawText(screen, "SCORE", x, y + 32);
  const score = String(p.score);
  drawText(screen, score, right - textWidth(score), y + 32);
  if (p.freePlay) drawTextCentered(screen, freePlayLine, centre, y + 46, "orange");
  else {
    drawText(screen, "TICKETS", x, y + 46);
    drawReels(screen, p.ticketReels, right, y + 46, "yellow");
  }
  screen.fillRect(x, y + 59, width, 1, sweetie.m);
  const count = w?.stamps.length ?? 0;
  drawText(screen, p.stamped ? "STAMP EARNED!" : "STAMPS", x, y + 66, p.stamped ? "yellow" : "white");
  drawText(screen, count + "/3", right - 20, y + 66, "yellow");
  if (w?.pinned) {
    const target = prize(w.pinned);
    const have = w.tickets - p.total + p.tickets;
    const price = have >= target.price ? "READY" : have + "/" + target.price;
    drawText(screen, target.name, x, y + 83, "blue");
    drawText(screen, price, right - textWidth(price), y + 83, "yellow");
    screen.fillRect(x, y + 95, width, 3, sweetie.d);
    if (have > 0)
      screen.fillRect(
        x,
        y + 95,
        Math.round(width * Math.min(1, have / target.price)),
        3,
        have >= target.price ? sweetie.g : sweetie.y,
      );
  } else if (o.software) {
    const game = minigame(o.software);
    const message =
      count === 3
        ? "GOLD CROWNS UNLOCKED"
        : w?.stamped(o.software) === true
          ? "3 STAMPS FOR GOLD CROWNS"
          : game.stampGoal;
    drawTextCentered(screen, message, centre, y + 85, "blue");
  }
  screen.fillRect(x, y + 104, width, 1, sweetie.m);
  if (p.counting || p.finalWin) {
    drawKey(screen, "SPACE", centre - 35, y + 117);
    drawText(screen, p.counting ? "SKIP" : "HUB", centre + 10, y + 119, "yellow");
    return;
  }
  screen.fillRect(p.replay ? centre - 31 : centre - 82, y + 110, p.replay ? 113 : 51, 11, sweetie.n);
  drawRowItem(screen, "HUB", centre - 56, y + 112, !p.replay, o.tick);
  drawRowItem(screen, w?.tokens === 0 ? "REPLAY FREE" : "REPLAY 1 TOKEN", centre + 24, y + 112, p.replay, o.tick);
  drawKey(screen, "←", centre - 61, y + 125);
  drawKey(screen, "→", centre - 47, y + 125);
  drawKey(screen, "SPACE", centre - 23, y + 125);
  drawTickerTextCentered(screen, w?.tokens === 0 && p.replay ? "NO TICKETS" : "SELECT", "white", centre + 43, y + 128);
}
