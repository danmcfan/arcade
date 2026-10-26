import { describe, expect, test } from "bun:test";
import {
  badgeTickSpacing,
  bannerText,
  badgesShown,
  beamDiveChance,
  beamHeight,
  beamTicks,
  beamWidth,
  breathe,
  captivePoints,
  breathePeriod,
  difficulty,
  entryWaves,
  extraLifeThresholds,
  fieldHeight,
  formation,
  formationPos,
  nextExtraLife,
  stageBadges,
  points,
  swayOffset,
  swayAmplitude,
  type EnemyKind,
  challengeIndex,
  challengeWaveSize,
  challengeWaves,
  hitMissRatio,
  isChallengingStage,
  perfectBonus,
  tallyBonus,
  waveBonus,
} from "./rules.ts";

describe("formation", () => {
  const slots = formation();

  test("4 Owls on top, 2 rows of 8 Wasps, 2 rows of 10 Moths: 40 enemies", () => {
    expect(slots.length).toBe(40);
    const rows = [0, 1, 2, 3, 4].map((r) => slots.filter((s) => s.row === r).map((s) => s.kind));
    expect(rows).toEqual([
      Array.from({ length: 4 }, (): EnemyKind => "owl"),
      Array.from({ length: 8 }, (): EnemyKind => "wasp"),
      Array.from({ length: 8 }, (): EnemyKind => "wasp"),
      Array.from({ length: 10 }, (): EnemyKind => "moth"),
      Array.from({ length: 10 }, (): EnemyKind => "moth"),
    ]);
  });

  test("rows run top to bottom, each centred on the playfield; every row 16 px apart, rows 16 px apart", () => {
    for (let r = 0; r < 5; r++) {
      const row = slots.filter((s) => s.row === r);
      const ys = new Set(row.map((s) => s.y));
      expect(ys.size).toBe(1);
      const xs = row.map((s) => s.x);
      expect((Math.min(...xs) + Math.max(...xs)) / 2).toBe(112);
      xs.slice(1).forEach((x, i) => {
        expect(x - (xs[i] ?? 0)).toBe(16);
      });
    }
    const rowY = [0, 1, 2, 3, 4].map((r) => slots.find((s) => s.row === r)?.y ?? 0);
    expect(rowY.slice(1).map((y, i) => y - (rowY[i] ?? 0))).toEqual([16, 16, 16, 16]);
  });

  test("swaying keeps every slot on the playfield", () => {
    for (const s of slots) {
      expect(s.x - swayAmplitude - 8).toBeGreaterThanOrEqual(0);
      expect(s.x + swayAmplitude + 8).toBeLessThanOrEqual(224);
    }
    const offsets = Array.from({ length: 400 }, (_, t) => swayOffset(t));
    expect(Math.max(...offsets)).toBe(swayAmplitude);
    expect(Math.min(...offsets)).toBe(-swayAmplitude);
  });
});

describe("formationPos", () => {
  const slots = formation();
  const peak = breathePeriod / 2;

  test("while the formation fills, every slot sways by the same x offset", () => {
    for (const t of [0, 10, 40, 100]) {
      for (const s of slots)
        expect(formationPos(s, { phase: "sway", ticks: t, breatheFrom: 0 })).toEqual({
          x: s.x + swayOffset(t),
          y: s.y,
        });
    }
  });

  test("breathing starts and ends each pulse at the slots themselves, widest halfway", () => {
    expect(breathe(0)).toBe(1);
    expect(breathe(breathePeriod)).toBe(1);
    expect(breathe(peak)).toBeGreaterThan(1);
    for (let t = 0; t < breathePeriod; t++) expect(breathe(t)).toBeLessThanOrEqual(breathe(peak));
  });

  test("breathing keeps the centre column fixed and moves outer columns apart at the peak", () => {
    const owls = slots.filter((s) => s.row === 0);
    const [left, right] = [owls[0], owls.at(-1)];
    if (left === undefined || right === undefined) throw new Error("no owls");
    const width = (t: number): number =>
      formationPos(right, { phase: "breathe", ticks: t, breatheFrom: 0 }).x -
      formationPos(left, { phase: "breathe", ticks: t, breatheFrom: 0 }).x;
    expect(width(peak)).toBeGreaterThan(width(0));
    const centre = { kind: "moth" as const, row: 3, col: 0, x: 112, y: slots[30]?.y ?? 0 };
    for (let t = 0; t < breathePeriod; t++)
      expect(formationPos(centre, { phase: "breathe", ticks: t, breatheFrom: 0 }).x).toBe(112);
  });

  test("breathing moves the rows apart at the peak", () => {
    const top = slots[0];
    const bottom = slots.at(-1);
    if (top === undefined || bottom === undefined) throw new Error("no slots");
    const height = (t: number): number =>
      formationPos(bottom, { phase: "breathe", ticks: t, breatheFrom: 0 }).y -
      formationPos(top, { phase: "breathe", ticks: t, breatheFrom: 0 }).y;
    expect(height(peak)).toBeGreaterThan(height(0));
  });

  test("breathing keeps every slot on the playfield", () => {
    for (const s of slots) {
      const p = formationPos(s, { phase: "breathe", ticks: peak, breatheFrom: 0 });
      expect(p.x - 8).toBeGreaterThanOrEqual(0);
      expect(p.x + 8).toBeLessThanOrEqual(224);
    }
  });
});

describe("difficulty", () => {
  test("pins every knob, stage by stage", () => {
    // stage: diveInterval, diversPerDive, maxDiving, shotsPerDive, escortShots, entryShotChance, entryShots, shotDrift
    const table: [number, number, number, number, number, number, number, number, number][] = [
      [1, 180, 1, 2, 1, 0, 0, 1, 0.5],
      [2, 170, 1, 2, 1, 0, 0.05, 1, 0.5556],
      [3, 160, 1, 2, 1, 0, 0.07, 1, 0.6111],
      [4, 150, 1, 2, 1, 0, 0.09, 1, 0.6667],
      [5, 140, 2, 3, 1, 0, 0.11, 1, 0.7222],
      [6, 130, 2, 3, 2, 0, 0.13, 1, 0.7778],
      [7, 120, 2, 3, 2, 0, 0.15, 1, 0.8333],
      [8, 110, 2, 3, 2, 1, 0.15, 2, 0.8889],
      [9, 100, 3, 4, 2, 1, 0.15, 2, 0.9444],
      [10, 90, 3, 4, 2, 1, 0.15, 2, 1],
      [11, 80, 3, 4, 3, 1, 0.15, 2, 1],
      [13, 75, 3, 5, 3, 1, 0.15, 2, 1],
      [20, 75, 3, 5, 3, 1, 0.15, 2, 1],
    ];
    for (const [
      stage,
      diveInterval,
      diversPerDive,
      maxDiving,
      shotsPerDive,
      escortShots,
      chance,
      entryShots,
      drift,
    ] of table) {
      const d = difficulty(stage);
      expect({ stage, diveInterval: d.diveInterval, diversPerDive: d.diversPerDive, maxDiving: d.maxDiving }).toEqual({
        stage,
        diveInterval,
        diversPerDive,
        maxDiving,
      });
      expect({ stage, shotsPerDive: d.shotsPerDive, escortShots: d.escortShots, entryShots: d.entryShots }).toEqual({
        stage,
        shotsPerDive,
        escortShots,
        entryShots,
      });
      expect(d.entryShotChance).toBeCloseTo(chance, 6);
      expect(d.shotDrift).toBeCloseTo(drift, 3);
    }
  });

  test("divers fly faster from stage 6 to 10", () => {
    expect([1, 5, 6, 10, 15].map((s) => difficulty(s).diveSpeed)).toEqual([2, 2, 2.1, 2.5, 2.5]);
  });

  test("never gets easier on later stages", () => {
    for (let s = 1; s < 30; s++) {
      const now = difficulty(s);
      const next = difficulty(s + 1);
      expect(next.diveInterval).toBeLessThanOrEqual(now.diveInterval);
      expect(next.diversPerDive).toBeGreaterThanOrEqual(now.diversPerDive);
      expect(next.maxDiving).toBeGreaterThanOrEqual(now.maxDiving);
      expect(next.entryShotChance).toBeGreaterThanOrEqual(now.entryShotChance);
      expect(next.entryShots).toBeGreaterThanOrEqual(now.entryShots);
      expect(next.shotsPerDive).toBeGreaterThanOrEqual(now.shotsPerDive);
      expect(next.escortShots).toBeGreaterThanOrEqual(now.escortShots);
      expect(next.diveSpeed).toBeGreaterThanOrEqual(now.diveSpeed);
      expect(next.shotDrift).toBeGreaterThanOrEqual(now.shotDrift);
    }
  });
});

describe("points", () => {
  test("a diving kill is worth more than one in formation, and the Owl is worth the most", () => {
    for (const kind of ["moth", "wasp", "owl"] as const) {
      expect(points(kind, true)).toBeGreaterThan(points(kind, false));
    }
    expect(points("owl", false)).toBeGreaterThan(points("wasp", false));
    expect(points("wasp", false)).toBeGreaterThan(points("moth", false));
    expect(points("owl", true)).toBeGreaterThan(points("wasp", true));
  });
});

describe("captivePoints", () => {
  test("a captive is worth 500 in formation and 1000 diving", () => {
    expect(captivePoints).toEqual({ formation: 500, diving: 1000 });
  });
});

describe("entryWaves", () => {
  const slots = formation();
  const kindAt = (row: number, col: number): EnemyKind | undefined =>
    slots.find((s) => s.row === row && s.col === col)?.kind;

  test("5 waves of 8 fill every slot exactly once", () => {
    expect(entryWaves.length).toBe(5);
    const seen = entryWaves.flatMap((w) => {
      expect(w.pairs.length).toBe(4);
      return w.pairs.flat().map((s) => `${s.row},${s.col}`);
    });
    expect(seen.length).toBe(40);
    expect(new Set(seen)).toEqual(new Set(slots.map((s) => `${s.row},${s.col}`)));
  });

  test("Galaga's mix: 4 Moths and 4 Wasps, 4 Owls and 4 Wasps, 8 Wasps, 8 Moths, 8 Moths", () => {
    const mix = entryWaves.map((w) => {
      const kinds = w.pairs.flat().map((s) => kindAt(s.row, s.col));
      return {
        moth: kinds.filter((k) => k === "moth").length,
        wasp: kinds.filter((k) => k === "wasp").length,
        owl: kinds.filter((k) => k === "owl").length,
      };
    });
    expect(mix).toEqual([
      { moth: 4, wasp: 4, owl: 0 },
      { moth: 0, wasp: 4, owl: 4 },
      { moth: 0, wasp: 8, owl: 0 },
      { moth: 8, wasp: 0, owl: 0 },
      { moth: 8, wasp: 0, owl: 0 },
    ]);
    expect(entryWaves.map((w) => w.curve)).toEqual(["topCentre", "lowerLeft", "lowerRight", "topRight", "topLeft"]);
  });
});

describe("points for a diving Owl", () => {
  test("400 alone, 800 after 1 escort is shot, 1600 after both (Galaga's escort-kill bonus)", () => {
    expect([0, 1, 2].map((n) => points("owl", true, n))).toEqual([400, 800, 1600]);
  });

  test("escorts shot earlier count for nothing in formation or for other kinds", () => {
    expect(points("owl", false, 2)).toBe(points("owl", false));
    expect(points("wasp", true, 2)).toBe(points("wasp", true));
  });
});

describe("tractor beam", () => {
  test("an Owl beams from the bottom third, a beam 24 px wide, for 3 seconds, on half its dives", () => {
    expect(fieldHeight - (264 - beamHeight)).toBeLessThanOrEqual(fieldHeight / 3);
    expect([beamHeight, beamWidth, beamTicks, beamDiveChance]).toEqual([72, 24, 180, 0.5]);
  });
});

describe("nextExtraLife", () => {
  test("Galaga's default: 20,000 and 70,000, then every 70,000", () => {
    expect(extraLifeThresholds).toEqual({ first: 20_000, second: 70_000, every: 70_000 });
    expect([0, 19_990, 20_000, 69_999, 70_000, 139_999, 140_000, 210_000].map((s) => nextExtraLife(s))).toEqual([
      20_000, 20_000, 70_000, 70_000, 140_000, 140_000, 210_000, 280_000,
    ]);
  });
});

describe("stage badges", () => {
  test("the stage splits greedily into 50, 30, 20, 10, 5 and 1 badges", () => {
    expect(stageBadges(1)).toEqual([1]);
    expect(stageBadges(4)).toEqual([1, 1, 1, 1]);
    expect(stageBadges(7)).toEqual([5, 1, 1]);
    expect(stageBadges(27)).toEqual([20, 5, 1, 1]);
    expect(stageBadges(86)).toEqual([50, 30, 5, 1]);
  });

  test("badges are added one at a time, `badgeTickSpacing` ticks apart, from the stage's first tick", () => {
    expect(badgesShown(27, 0)).toBe(0);
    expect(badgesShown(27, 1)).toBe(1);
    expect(badgesShown(27, badgeTickSpacing)).toBe(1);
    expect(badgesShown(27, badgeTickSpacing + 1)).toBe(2);
    expect(badgesShown(27, 1000)).toBe(4);
  });
});

describe("Challenging Stage", () => {
  test("is every fourth stage from stage 3", () => {
    const stages = Array.from({ length: 12 }, (_, i) => i + 1).filter((s) => isChallengingStage(s));
    expect(stages).toEqual([3, 7, 11]);
    expect([3, 7, 11].map((s) => challengeIndex(s))).toEqual([0, 1, 2]);
  });

  test("a wave bonus rises with each Challenging Stage, then holds", () => {
    expect([3, 7, 11, 15, 19, 23, 27, 31, 99].map((s) => waveBonus(s))).toEqual([
      1000, 1000, 1500, 1500, 2000, 2000, 3000, 3000, 3000,
    ]);
  });

  test("the tally pays 100 a hit, or 10,000 for all 40", () => {
    expect(challengeWaves * challengeWaveSize).toBe(40);
    expect([0, 1, 39, 40].map((h) => tallyBonus(h))).toEqual([0, 100, 3900, perfectBonus]);
    expect(perfectBonus).toBe(10_000);
  });
});

describe("hitMissRatio", () => {
  test("is hits per shot as a percentage to 1 decimal, 0.0 with no shots", () => {
    expect(hitMissRatio(0, 0)).toBe("0.0");
    expect(hitMissRatio(100, 53)).toBe("53.0");
    expect(hitMissRatio(3, 1)).toBe("33.3");
    expect(hitMissRatio(4, 4)).toBe("100.0");
  });
});

describe("bannerText", () => {
  test("each kind shows its words, STAGE n with its number", () => {
    expect(bannerText({ kind: "player" })).toBe("PLAYER 1");
    expect(bannerText({ kind: "stage", stage: 12 })).toBe("STAGE 12");
    expect(bannerText({ kind: "challenging" })).toBe("CHALLENGING STAGE");
    expect(bannerText({ kind: "ready" })).toBe("READY");
  });
});
