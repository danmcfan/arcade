// Menu drawing shared by the title scene (title menu, hub pause menu) and the
// Game's minigame pause menu and payout: menu items with selection arrows,
// the controls table, and the dimmed backdrop behind a panel.
// Callers pass where to draw, so the same pieces fit the 192x176 hub and the
// bigger minigame layouts.

import type { Surface } from "../engine/surface.ts";
import { sweetie } from "./sweetie16.ts";
import { drawHeading, drawKey, drawPanel, drawText, drawTextCentered, keyWidth, textWidth, type Ink } from "./text.ts";

/** Sweetie 16 #1a1c2c at 75%, premultiplied: darkens what is behind a panel. */
export const dimColour = { r: 20, g: 21, b: 33, a: 192 };

/** Darken a rect behind a panel. */
export function dim(screen: Surface, x: number, y: number, w: number, h: number): void {
  screen.fillPremul(x, y, w, h, dimColour);
}

/** How far the selection arrows sit out from their resting place: 0, 1 or 2 px, easing in and out every 40 ticks. */
export function arrowOffset(tick: number): number {
  return Math.round(1 - Math.cos((tick * 2 * Math.PI) / 40));
}

/**
 * Menu items 12 px apart, centred on `centre`; the selected one is yellow
 * between arrows. Items listed in `greyed` can't be chosen right now: they
 * are grey, even when selected.
 */
export function drawMenuItems(
  screen: Surface,
  items: readonly string[],
  cursor: number,
  top: number,
  tick: number,
  centre: number,
  greyed: readonly number[] = [],
): void {
  const off = arrowOffset(tick);
  items.forEach((label, i) => {
    const y = top + i * 12;
    const grey = greyed.includes(i);
    if (i !== cursor) {
      drawTextCentered(screen, label, centre, y, grey ? "grey" : "white");
      return;
    }
    const half = Math.trunc(textWidth(label) / 2);
    screen.fillRect(centre - half - 10, y - 2, half * 2 + 20, 11, sweetie.n);
    drawTextCentered(screen, label, centre, y, grey ? "grey" : "yellow");
    drawText(screen, ">", centre - half - 8 - off, y, "yellow");
    drawText(screen, "<", centre - half + textWidth(label) + 4 + off, y, "yellow");
  });
}

/** One row of a controls table: groups of keys, then what they do. */
export interface ControlRow {
  keys: readonly (readonly string[])[];
  label: string;
}

/** The MOVE row every controls table starts with, so its key caps match everywhere. */
export const moveControl: ControlRow = { keys: [["↑", "←", "↓", "→"], ["WASD"]], label: "MOVE" };

const stackedRowHeight = 22;

/** The controls every screen shows, with the same labels everywhere. */
export const standardControls: readonly ControlRow[] = [
  moveControl,
  { keys: [["E"], ["SPACE"], ["ENTER"]], label: "PLAY / ACTION" },
  { keys: [["Q"], ["ESC"], ["BACKSPACE"]], label: "BACK / PAUSE" },
];

/** Height of a stacked controls table with `rows` rows. */
export function stackedControlsHeight(rows: number): number {
  return rows * stackedRowHeight - 2;
}

/** Width of a row's key caps, groups 4 px apart. */
function keysWidth(row: ControlRow): number {
  return (
    row.keys.reduce((w, group, g) => w + (g > 0 ? 4 : 0) + group.reduce((gw, k) => gw + keyWidth(k) + 1, 0), 0) - 1
  );
}

/**
 * A controls table for rows too wide to sit beside their labels: each label,
 * centred on `centre`, over its key caps. Its top edge is at `top`.
 */
export function drawStackedControls(screen: Surface, rows: readonly ControlRow[], centre: number, top: number): void {
  rows.forEach((row, r) => {
    const y = top + r * stackedRowHeight;
    if (row.keys.length === 0) {
      screen.fillRect(centre - 85, y + 2, 170, 14, sweetie.d);
      drawTextCentered(screen, row.label, centre, y + 5, "yellow");
      return;
    }
    drawTextCentered(screen, row.label, centre, y, "white");
    let x = centre - Math.trunc(keysWidth(row) / 2);
    row.keys.forEach((group, g) => {
      if (g > 0) x += 4;
      for (const key of group) x += drawKey(screen, key, x, y + 9) + 1;
    });
  });
}

/** Width of the pause panels (hub and minigame), without a note. */
export const pausePanelWidth = 120;
/** Height of a pause panel (hub and minigame) listing `items` items. */
export function pausePanelHeight(items: number): number {
  return 28 + items * 12;
}

/** A note drawn after a menu item, e.g. NO TICKETS beside QUIT GAME. */
export interface ItemNote {
  item: number;
  text: string;
  ink: Ink;
}

/** The note for the first item that has one, drawn orange (QUIT GAME's NO TICKETS). */
export function pauseNote(items: readonly { note?: string }[]): ItemNote | undefined {
  const item = items.findIndex((i) => i.note !== undefined);
  const text = items[item]?.note;
  return text === undefined ? undefined : { item, text, ink: "orange" };
}

/**
 * The PAUSED panel with its top at `y`, centred on `centre`. With a note the
 * panel widens to fit it to the right of its item, and the items move left.
 */
export function drawPausePanel(
  screen: Surface,
  items: readonly string[],
  cursor: number,
  tick: number,
  centre: number,
  y: number,
  note?: ItemNote,
): void {
  const extra = note ? textWidth(note.text) + 12 : 0;
  const w = pausePanelWidth + extra;
  drawPanel(screen, centre - w / 2, y, w, pausePanelHeight(items.length));
  drawHeading(screen, "PAUSED", centre, y + 8);
  const listCentre = centre - extra / 2;
  drawMenuItems(screen, items, cursor, y + 22, tick, listCentre);
  if (note) {
    const label = items[note.item] ?? "";
    const x = listCentre - Math.trunc(textWidth(label) / 2) + textWidth(label) + 14;
    drawText(screen, note.text, x, y + 22 + note.item * 12, note.ink);
  }
}

/** Width of the controls panel. */
export const controlsPanelWidth = 184;

/** Height of the controls panel around a table of `rows` rows. */
export function controlsPanelHeight(rows: number): number {
  return stackedControlsHeight(rows) + 28;
}

/** The CONTROLS panel with its left edge at `x` and top at `y`, around a stacked table. */
export function drawControlsPanel(screen: Surface, rows: readonly ControlRow[], x: number, y: number): void {
  const w = controlsPanelWidth;
  const h = controlsPanelHeight(rows.length);
  const centre = x + w / 2;
  drawPanel(screen, x, y, w, h);
  drawHeading(screen, "CONTROLS", centre, y + 8);
  drawStackedControls(screen, rows, centre, y + 20);
}
