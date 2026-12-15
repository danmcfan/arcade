// The save behind "Continue": the player's high score on each machine, tokens, tickets, owned
// prizes, whether the player has had the arcade win, and where the player stood. Minigame
// progress is not saved. The title scene talks to a `SaveStore` so it stays DOM-free (D12); main.ts passes `localStorageStore()`, tests
// pass `memoryStore()`.

import type { SoftwareName } from "../game/software.ts";
import type { Direction } from "../engine/input.ts";
import { currentPrizeId, isPrizeId, type PrizeId } from "../arcade/prizes.ts";
import { eachMachine, noHighScores, startingTokens, Wallet, type HighScores } from "../arcade/wallet.ts";
import type { Progress } from "../game/game.ts";

export interface SaveData extends Progress {
  /**
   * Format version. Older saves are upgraded on load: `v: 1` (no tokens,
   * tickets or prizes), `v: 2` (no prizes) and `v: 3`. Before `v: 4` every
   * machine shared one `highScore`; no one machine can claim it, so it is
   * dropped and each machine starts at 0. Before `v: 5` no save had the
   * arcade win. Before v6 no stamps or pinned goal. Any other `v` is ignored.
   */
  v: 6;
}

/**
 * The current format version. Bumping it needs a fixture of the previous
 * version's save in test/fixtures/saves/ (save.test.ts).
 */
export const saveVersion = 6;

/** What a `v: 1` save gets on upgrade: a New game's tokens and tickets. */
const v1Upgrade = { tokens: startingTokens, tickets: 0 };

export interface SaveStore {
  /** The stored save, or null when there is none or it is unreadable. */
  load(): SaveData | null;
  save(data: SaveData): void;
  clear(): void;
}

const DIRECTIONS: ReadonlySet<unknown> = new Set<Direction>(["UP", "DOWN", "LEFT", "RIGHT"]);

function isDirection(v: unknown): v is Direction {
  return DIRECTIONS.has(v);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object";
}

function finite(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function count(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

function highScores(v: unknown): HighScores | null {
  if (!isRecord(v)) return null;
  if (!Object.keys(noHighScores).every((name) => score(v[name]))) return null;
  return eachMachine((name) => Number(v[name]));
}

function score(v: unknown): v is number {
  return finite(v) && v >= 0;
}

/** Validate untrusted JSON (from storage) as a save; null if it is not one. */
export function parseSave(raw: unknown): SaveData | null {
  if (!isRecord(raw)) return null;
  const o = raw;
  const v = o["v"];
  if (v !== 1 && v !== 2 && v !== 3 && v !== 4 && v !== 5 && v !== 6) return null;
  const scores = v >= 4 ? highScores(o["highScores"]) : noHighScores;
  if (scores === null) return null;
  const p = o["player"];
  if (!isRecord(p)) return null;
  const dir = p["dir"];
  if (!finite(p["x"]) || !finite(p["y"]) || !isDirection(dir)) return null;
  const tokens = v === 1 ? v1Upgrade.tokens : o["tokens"];
  const tickets = v === 1 ? v1Upgrade.tickets : o["tickets"];
  if (!count(tokens) || !count(tickets)) return null;
  // v1 and v2 saves own no prizes.
  const saved = v >= 3 ? o["prizes"] : [];
  if (!Array.isArray(saved)) return null;
  // A prize retired by #268 comes back as the prize that replaced it.
  const prizes: unknown[] = saved.map((id) => currentPrizeId(id));
  if (!prizes.every((id): id is PrizeId => isPrizeId(id))) return null;
  // Saves before v5 have not had the arcade win.
  const arcadeWon = v >= 5 ? o["arcadeWon"] : false;
  if (typeof arcadeWon !== "boolean") return null;
  const stamps = v === 6 ? o["stamps"] : undefined;
  const pin = v === 6 ? o["pin"] : undefined;
  if (pin !== undefined && !isPrizeId(pin)) return null;
  if (
    stamps !== undefined &&
    (!Array.isArray(stamps) ||
      !stamps.every((s: unknown): s is SoftwareName => typeof s === "string" && Object.hasOwn(noHighScores, s)))
  )
    return null;
  const wallet = new Wallet({
    highScores: scores,
    tokens,
    tickets,
    prizes,
    arcadeWon,
    ...(pin ? { pin } : {}),
    ...(stamps ? { stamps } : {}),
  });
  return {
    v: saveVersion,
    ...wallet.toProgress(),
    player: { x: p["x"], y: p["y"], dir },
  };
}

export function memoryStore(initial: SaveData | null = null): SaveStore {
  let data = initial;
  return {
    load: () => data,
    save: (d) => {
      data = d;
    },
    clear: () => {
      data = null;
    },
  };
}

export const saveKey = "arcade.save";

/**
 * Browser only. Storage can be missing or throw (private windows, blocked
 * site data); then the game runs without a save.
 */
export function localStorageStore(key = saveKey): SaveStore {
  return {
    load() {
      try {
        const raw = localStorage.getItem(key);
        return raw === null ? null : parseSave(JSON.parse(raw));
      } catch {
        return null;
      }
    },
    save(d) {
      try {
        localStorage.setItem(key, JSON.stringify(d));
      } catch {
        // No storage: Continue just stays unavailable.
      }
    },
    clear() {
      try {
        localStorage.removeItem(key);
      } catch {
        // As above.
      }
    },
  };
}
