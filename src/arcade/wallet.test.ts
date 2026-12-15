import { describe, expect, test } from "bun:test";
import { prizes, type PrizeId } from "./prizes.ts";
import {
  houseHighScores,
  noHighScores,
  pointsPerTicket,
  startingTokens,
  ticketsFor,
  ticketsPerToken,
  Wallet,
  type WalletProgress,
} from "./wallet.ts";

function wallet(p: Partial<WalletProgress> = {}): Wallet {
  return new Wallet({
    highScores: noHighScores,
    tokens: startingTokens,
    tickets: 0,
    prizes: [],
    arcadeWon: false,
    ...p,
  });
}

function counts(w: Wallet): { tokens: number; tickets: number } {
  return { tokens: w.tokens, tickets: w.tickets };
}

describe("a new Wallet", () => {
  test("holds a New game's 5 tokens, no tickets, no prizes and no high score", () => {
    expect(new Wallet().toProgress()).toEqual({
      highScores: { sweetSam: 0, firefly: 0, brassMonkey: 0 },
      tokens: 5,
      tickets: 0,
      prizes: [],
      arcadeWon: false,
    });
    expect(startingTokens).toBe(5);
  });

  test("keeps restored prizes once each, in catalogue order", () => {
    expect(wallet({ prizes: ["sleepyBees", "smokeBomb", "sleepyBees"] }).prizes).toEqual(["smokeBomb", "sleepyBees"]);
    expect(wallet({ prizes: ["wings", "smokeBomb", "firecracker", "wings"] }).prizes).toEqual([
      "smokeBomb",
      "firecracker",
      "wings",
    ]);
  });

  test("toProgress is a copy", () => {
    const w = wallet({ prizes: ["smokeBomb"] });
    w.toProgress().prizes.push("wings");
    expect(w.prizes).toEqual(["smokeBomb"]);
  });
});

describe("startRun", () => {
  test("spends a token for a paid run, and plays free with none", () => {
    const w = wallet({ tokens: 1 });
    expect(w.startRun()).toBe("paid");
    expect(w.tokens).toBe(0);
    expect(w.startRun()).toBe("free");
    expect(w.tokens).toBe(0);
  });
});

describe("settleRun", () => {
  test("a paid run pays 1 ticket per pointsPerTicket points rounded down, at least 1", () => {
    expect(pointsPerTicket).toBe(250);
    for (const [score, tickets] of [
      [3549, 14],
      [500, 2],
      [3500, 14],
      [249, 1],
      [0, 1],
    ] as const) {
      const w = wallet({ tickets: 3 });
      expect(ticketsFor(score)).toBe(tickets);
      expect(w.settleRun("sweetSam", score, "paid")).toBe(tickets);
      expect(w.tickets).toBe(3 + tickets);
    }
  });

  test("free play and a direct start pay no tickets", () => {
    const w = wallet({ tickets: 3 });
    expect(w.settleRun("sweetSam", 1420, "free")).toBe(0);
    expect(w.settleRun("sweetSam", 1420, "direct")).toBe(0);
    expect(w.tickets).toBe(3);
  });

  test("a run keeps the best score as the player's high score on its own machine only", () => {
    const w = wallet({ highScores: { sweetSam: 500, firefly: 0, brassMonkey: 40 } });
    w.settleRun("sweetSam", 300, "paid");
    expect(w.highScore("sweetSam")).toBe(500);
    w.settleRun("sweetSam", 900, "free");
    expect(w.highScore("sweetSam")).toBe(900);
    w.settleRun("firefly", 1200, "direct");
    expect(w.toProgress().highScores).toEqual({ sweetSam: 900, firefly: 1200, brassMonkey: 40 });
  });
});

describe("the house high score", () => {
  test("is fixed per machine, the same for every wallet", () => {
    expect(houseHighScores).toEqual({ sweetSam: 30000, firefly: 40000, brassMonkey: 25000 });
  });

  test("a machine is beaten only once its player high score is above the house high score", () => {
    const w = wallet();
    w.settleRun("brassMonkey", 25000, "paid");
    expect(w.beaten("brassMonkey")).toBe(false);
    w.settleRun("brassMonkey", 25001, "paid");
    expect(w.beaten("brassMonkey")).toBe(true);
    expect(w.beaten("sweetSam")).toBe(false);
  });

  test("HI shows the house high score until the machine is beaten, then the player's", () => {
    const w = wallet();
    w.settleRun("firefly", 3000, "paid");
    expect(w.shownHighScore("firefly")).toBe(40000);
    w.settleRun("firefly", 40200, "paid");
    expect(w.shownHighScore("firefly")).toBe(40200);
  });
});

describe("exchange: the change machine", () => {
  test("costs 5 tickets", () => {
    expect(ticketsPerToken).toBe(5);
  });

  test("with 5 or more tickets a token costs 5 tickets, whatever the tokens", () => {
    for (const [before, after] of [
      [
        { tokens: 0, tickets: 5 },
        { tokens: 1, tickets: 0 },
      ],
      [
        { tokens: 3, tickets: 5 },
        { tokens: 4, tickets: 0 },
      ],
      [
        { tokens: 0, tickets: 12 },
        { tokens: 1, tickets: 7 },
      ],
      [
        { tokens: 2, tickets: 12 },
        { tokens: 3, tickets: 7 },
      ],
    ] as const) {
      const w = wallet(before);
      expect(w.exchange()).toBe("token");
      expect(counts(w)).toEqual(after);
    }
  });

  test("with 0 tokens and 0 to 4 tickets the last-chance token takes all the tickets", () => {
    for (let tickets = 0; tickets < ticketsPerToken; tickets++) {
      const w = wallet({ tokens: 0, tickets });
      expect(w.exchange()).toBe("lastChance");
      expect(counts(w)).toEqual({ tokens: 1, tickets: 0 });
    }
  });

  test("with 1 or more tokens and 0 to 4 tickets there is no sale", () => {
    for (const tokens of [1, 4]) {
      for (let tickets = 0; tickets < ticketsPerToken; tickets++) {
        const w = wallet({ tokens, tickets });
        expect(w.exchange()).toBe("short");
        expect(counts(w)).toEqual({ tokens, tickets });
      }
    }
  });
});

describe("prizes at the counter", () => {
  test("a prize takes its price once and joins the owned prizes in catalogue order", () => {
    const w = wallet({ tickets: 230, prizes: ["sleepyBees"] });
    expect(w.buy("runningShoes")).toBe(true);
    expect(w.tickets).toBe(80);
    expect(w.prizes).toEqual(["runningShoes", "sleepyBees"]);
    expect(w.owns("runningShoes")).toBe(true);

    const b = wallet({ tickets: 475, prizes: ["umbrella", "smokeBomb"] });
    expect(b.buy("pocketWatch")).toBe(true);
    expect(b.tickets).toBe(75);
    expect(b.prizes).toEqual(["smokeBomb", "umbrella", "pocketWatch"]);
  });

  test("an owned prize can't be bought again", () => {
    const w = wallet({ tickets: 85 });
    expect(w.buy("smokeBomb")).toBe(true);
    expect(w.tickets).toBe(35);
    expect(w.buy("smokeBomb")).toBe(false);
    expect(w.tickets).toBe(35);
  });

  test("an unaffordable prize can't be bought", () => {
    for (const [tickets, owned, id] of [
      [49, [], "smokeBomb"],
      [149, ["smokeBomb"], "runningShoes"],
      [399, [], "sleepyBees"],
      [149, [], "springBoots"],
    ] as const) {
      const w = wallet({ tickets, prizes: [...owned] });
      expect(w.buy(id)).toBe(false);
      expect(w.owns(id)).toBe(false);
      expect(w.tickets).toBe(tickets);
    }
  });

  test("counter lists every prize's offer in catalogue order", () => {
    expect(wallet({ tickets: 160, prizes: ["smokeBomb", "glowStick"] }).counter().prizes).toEqual([
      "owned",
      "buy",
      "short",
      "buy",
      "owned",
      "short",
      "buy",
      "buy",
      "short",
    ]);
    expect(wallet().counter().prizes).toHaveLength(prizes.length);
  });
});

describe("canBuy", () => {
  test("says whether the counter would sell an item", () => {
    const w = wallet({ tokens: 1, tickets: 160, prizes: ["smokeBomb"] });
    expect(w.canBuy("smokeBomb")).toBe(false);
    expect(w.canBuy("glowStick")).toBe(true);
    expect(wallet({ tickets: 0 }).canBuy("glowStick")).toBe(false);
  });
});

describe("version", () => {
  test("goes up on every change and only then", () => {
    const w = wallet({ tokens: 1, tickets: 55 });
    const steps: [string, () => unknown, boolean][] = [
      ["paid start", () => w.startRun(), true],
      ["free start", () => w.startRun(), false],
      ["paid settle", () => w.settleRun("sweetSam", 0, "paid"), true],
      ["free settle, no new best", () => w.settleRun("sweetSam", 0, "free"), false],
      ["direct settle, new best", () => w.settleRun("sweetSam", 50, "direct"), true],
      ["token", () => w.exchange(), true],
      ["prize", () => w.buy("smokeBomb" satisfies PrizeId), true],
      ["owned prize", () => w.buy("smokeBomb"), false],
      ["short token", () => w.exchange(), false],
    ];
    for (const [name, act, changes] of steps) {
      const before = w.version;
      act();
      expect({ name, changed: w.version !== before }).toEqual({ name, changed: changes });
    }
  });

  test("a purchase that keeps the prize count the same still changes it", () => {
    const w = wallet({ tokens: 2, tickets: 10 });
    const before = w.version;
    w.exchange();
    expect(w.prizes).toHaveLength(0);
    expect(w.version).not.toBe(before);
  });
});

describe("the arcade win", () => {
  const allBeaten = { sweetSam: 30_001, firefly: 40_001, brassMonkey: 25_001 };

  test("a New game has not had it", () => {
    expect(new Wallet().arcadeWon).toBe(false);
    expect(new Wallet().toProgress().arcadeWon).toBe(false);
  });

  test("beating the last house high score wins the arcade once", () => {
    const w = wallet({ highScores: { ...allBeaten, brassMonkey: 0 } });
    w.settleRun("brassMonkey", 20_000, "paid");
    expect(w.winArcade()).toBe(false);
    w.settleRun("brassMonkey", 26_000, "paid");
    const before = w.version;
    expect(w.winArcade()).toBe(true);
    expect(w.arcadeWon).toBe(true);
    expect(w.version).toBeGreaterThan(before);
    w.settleRun("sweetSam", 50_000, "paid");
    expect(w.winArcade()).toBe(false);
    expect(w.arcadeWon).toBe(true);
  });

  test("is not won while any machine is unbeaten", () => {
    const w = wallet({ highScores: { ...allBeaten, firefly: houseHighScores.firefly } });
    expect(w.winArcade()).toBe(false);
    expect(w.arcadeWon).toBe(false);
  });

  test("is kept in the progress and restored from it", () => {
    const w = wallet({ highScores: allBeaten });
    w.winArcade();
    const restored = new Wallet(w.toProgress());
    expect(restored.arcadeWon).toBe(true);
    expect(restored.winArcade()).toBe(false);
  });
});
test("each stamp updates the save once, independently of the house records", () => {
  const w = wallet();
  for (const name of ["sweetSam", "brassMonkey", "firefly"] as const) {
    expect(w.stamp(name)).toBe(true);
    expect(w.stamp(name)).toBe(false);
  }
  expect(w.version).toBe(3);
  const restored = new Wallet(w.toProgress());
  expect(restored.stamps).toEqual(w.stamps);
  expect(restored.stamp("sweetSam")).toBe(false);
  expect(restored.winArcade()).toBe(false);
});
