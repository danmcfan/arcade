import { describe, expect, test } from "bun:test";
import { digitReelDurationFrames } from "../ui/digitReel.ts";
import { Payout, ticksPerTicket } from "./payout.ts";

/** Step until `done` or `limit` ticks; returns the ticks on which a ticket was paid. */
function runOut(p: Payout, limit = 10_000): number[] {
  const paid: number[] = [];
  for (let t = 1; t <= limit && p.counting; t++) {
    if (p.step(false)) paid.push(t);
  }
  return paid;
}

describe("Payout: a paid run", () => {
  test("a tick between tickets outlasts a digit spin, so no reel misses its new target", () => {
    expect(ticksPerTicket).toBeGreaterThan(digitReelDurationFrames);
  });

  test("opens on the score and 0 tickets, counting", () => {
    const p = new Payout(3570, 14, false);
    expect(p.snapshot()).toEqual({ score: 3570, tickets: 0, total: 14, freePlay: false, counting: true });
  });

  test("the first three clicks are individual, then the batches accelerate", () => {
    const p = new Payout(54890, 219, false);
    const paid: number[] = [];
    for (let tick = 1; tick <= 180; tick++) {
      if (p.step(false)) paid.push(p.tickets);
      expect(p.score).toBe(54890);
    }
    expect(paid).toEqual([1, 2, 3, 12, 38, 81, 142, 219]);
    expect(p.counting).toBe(false);
    expect(p.ticketReels.map((r) => r.settledDigit)).toEqual([0, 0, 0, 2, 1, 9]);
  });
  test("even a record run finishes in under three seconds", () => {
    for (const total of [1, 2, 3, 4, 6, 7, 14, 999999]) {
      const p = new Payout(total * 250, total, false);
      const clicks = runOut(p, 179);
      expect(clicks.slice(0, 3)).toEqual([20, 40, 60].slice(0, total));
      expect(p.counting).toBe(false);
      expect(p.tickets).toBe(total);
      expect(p.ticketReels.every((r) => !r.active)).toBe(true);
    }
  });
  test("a score under pointsPerTicket pays 1 ticket", () => {
    const p = new Payout(60, 1, false);
    expect(runOut(p)).toEqual([ticksPerTicket]);
    expect([p.score, p.tickets]).toEqual([60, 1]);
  });

  test("counting ends only once the reels have settled", () => {
    const p = new Payout(60, 1, false);
    for (let t = 0; t < ticksPerTicket; t++) p.step(false);
    expect(p.counting).toBe(true);
    expect(p.ticketReels[5].active).toBe(true);
    for (let t = 0; t < digitReelDurationFrames; t++) p.step(false);
    expect(p.counting).toBe(false);
  });

  test("the reels spin towards the shown values", () => {
    const p = new Payout(3570, 14, false);
    for (let t = 0; t < ticksPerTicket; t++) p.step(false);
    expect(p.ticketReels[5].active).toBe(true);
    expect([p.ticketReels[5].from, p.ticketReels[5].to]).toEqual([0, 1]);
  });

  test("Space during the count jumps to the totals, reels settled; Space again closes", () => {
    const p = new Payout(3570, 14, false);
    for (let t = 0; t < 30; t++) p.step(false);
    expect(p.step(true)).toBe(false);
    expect(p.snapshot()).toEqual({ score: 3570, tickets: 14, total: 14, freePlay: false, counting: false });
    expect(p.ticketReels.map((r) => r.settledDigit)).toEqual([0, 0, 0, 0, 1, 4]);
    p.step(false);
    expect(p.done).toBe(false);
    p.step(true);
    expect(p.done).toBe(true);
  });

  test("Space after the count closes it", () => {
    const p = new Payout(60, 1, false);
    runOut(p);
    p.step(true);
    expect(p.done).toBe(true);
  });
});

describe("Payout: free play", () => {
  test("shows the score, pays nothing and one Space closes it", () => {
    const p = new Payout(3570, 0, true);
    expect(p.snapshot()).toEqual({ score: 3570, tickets: 0, total: 0, freePlay: true, counting: false });
    for (let t = 0; t < 100; t++) expect(p.step(false)).toBe(false);
    expect(p.score).toBe(3570);
    p.step(true);
    expect(p.done).toBe(true);
  });
});
