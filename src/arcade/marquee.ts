// Cabinet lamps, the desk's stamp card and the three-stamp prize.
// All motion samples the room clock. No game randomness or timers in the art.
import type { Surface } from "../engine/surface.ts";
import { sweetie, type SweetieLetter } from "../ui/sweetie16.ts";
import type { SoftwareName } from "../game/software.ts";
import type { State } from "./state.ts";

const ink: Record<SoftwareName, SweetieLetter> = { brassMonkey: "g", sweetSam: "y", firefly: "c" };
const crown = ["....w....", "y..yyy..y", "yy.yoy.yy", "oyyyyyyyo", ".ooooooo.", ".yyywyyy."];
const icons: Record<SoftwareName, string[]> = {
  brassMonkey: ["..#..", "..##.", "..###", ".#.#.", "#...."],
  sweetSam: ["#...#", "#####", "#.#.#", "#...#", ".###."],
  firefly: ["..#..", "#.#.#", ".###.", "..#..", ".#.#."],
};

function pixels(s: Surface, rows: string[], x: number, y: number, accent: SweetieLetter): void {
  rows.forEach((row, j) => {
    for (const [i, ch] of Array.from(row).entries()) {
      if (ch === ".") continue;
      const c = ch === "w" ? "w" : ch === "y" ? "y" : ch === "o" ? "o" : accent;
      s.fillRect(x + i, y + j, 1, 1, sweetie[c]);
    }
  });
}

export function drawMarquees(s: Surface, state: State, tick: number, b: number): void {
  const complete = state.wallet.stamps.length === 3;
  for (const m of state.machines) {
    const x = m.rect.x + b;
    const y = m.rect.y + b;
    const c = ink[m.name];
    if (!state.wallet.stamped(m.name)) continue;
    if (complete) {
      pixels(s, crown, x + 4, y - 6, c);
      s.fillRect(x + 6, y - 3, 1, 1, sweetie[c]);
      s.fillRect(x + 10, y - 3, 1, 1, sweetie[c]);
    }
    for (let i = 0; i < 6; i++) {
      const phase = (Math.floor(tick / 7) + i) % 3;
      s.fillRect(x + 2 + 2 * i, y, 1, 1, phase === 0 ? sweetie.w : sweetie[c]);
      s.fillRect(x + (i < 3 ? 0 : 15), y + 2 + (i % 3) * 2, 1, 1, phase === 0 ? sweetie[c] : sweetie.d);
    }
    if (!m.screen.on && m.screen.ticks > 12) {
      pixels(s, icons[m.name], x + 5 + (Math.floor(tick / 40) % 2), y + 7, c);
    }
  }
}

export function drawCard(s: Surface, state: State, tick: number, b: number, remaining: number): void {
  const names: SoftwareName[] = ["brassMonkey", "sweetSam", "firefly"];
  const stamp = state.wallet.stamps.at(-1);
  const drop = Math.max(0, remaining - 120);
  s.fillRect(b + 73, b + 109, 14, 8, sweetie.k);
  s.fillRect(b + 74, b + 110, 12, 6, sweetie.y);
  names.forEach((name, i) => {
    const x = b + 75 + 4 * i;
    s.fillRect(x, b + 111, 2, 4, sweetie.n);
    if (state.wallet.stamped(name) && (name !== stamp || drop === 0)) s.fillRect(x, b + 112, 2, 2, sweetie[ink[name]]);
    if (name === stamp && drop > 0) {
      const y = b + 109 - Math.floor((drop * drop) / 38);
      s.fillRect(x - 1, y - 3, 4, 3, sweetie.r);
      s.fillRect(x - 2, y, 6, 2, sweetie.w);
    }
  });
  if (remaining > 0) {
    for (let i = 0; i < 24; i++) {
      const phase = (tick + 19 * i) % 62;
      const x = b + 80 + Math.round((i % 2 ? 1 : -1) * phase * (0.4 + (i % 6) * 0.15));
      const y = b + 109 - Math.round((1 + (i % 4) * 0.21) * phase * (1 - phase / 62));
      s.fillRect(x, y, 1 + (phase % 2), 1, phase < 8 ? sweetie.w : i % 3 === 0 ? sweetie.c : sweetie.y);
    }
  }
}
