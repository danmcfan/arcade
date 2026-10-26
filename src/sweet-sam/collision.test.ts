import { beforeEach, describe, expect, test } from "bun:test";
import * as rng from "../engine/rng.ts";
import { NO_INPUT } from "../engine/input.ts";
import { SweetSamSoftware } from "./software.ts";
import { Entity } from "./entity.ts";
import { moveEntity } from "./update.ts";
import { flowerPoints, flowerX, flowerY, onFlower } from "./flower.ts";
import type { BeeSetup, LevelSetup } from "./level.ts";

beforeEach(() => {
  rng.seed(1);
});

const held: BeeSetup = { home: true, dotMinimum: 1000 };

describe("the bear eats the flower at any speed", () => {
  test("sweeping through it at 1.25 px/tick from every sub-pixel start touches its tiles", () => {
    for (let start = flowerX + 28; start < flowerX + 38; start += 1 / 16) {
      const p = new Entity();
      p.x = start;
      p.y = flowerY;
      p.direction = "LEFT";
      p.velocity = 1.25;
      let ate = false;
      for (let t = 0; t < 50 && !ate; t++) {
        moveEntity(p, []);
        ate = onFlower(p);
      }
      expect([start, ate]).toEqual([start, true]);
    }
  });

  test.each([1, 5, 21])("a running bear on level %i scores the flower", (level) => {
    for (let k = 0; k < 16; k++) {
      const setup: LevelSetup = {
        level,
        flowerTicks: 300,
        bees: [held, held, held, held],
        player: { x: flowerX + 24 + k / 16, y: flowerY },
      };
      const s = new SweetSamSoftware(0, undefined, setup);
      const before = s.score();
      for (let t = 0; t < 40; t++) s.update(NO_INPUT);
      expect(s.score() - before).toBeGreaterThanOrEqual(flowerPoints(level));
    }
  });
});

describe("the bear cannot pass through a bee", () => {
  test("a bee swapping tiles with the bear catches it", () => {
    const s = new SweetSamSoftware(0, undefined, {
      bees: [{ x: 104.5, y: flowerY, dir: "LEFT", home: false }, held, held, held],
      player: { x: 103.5, y: flowerY, dir: "RIGHT" },
    });
    s.update(NO_INPUT);
    expect(s.level.state()).toBe("DEATHWAIT");
  });

  test("a bee the bear walks into this tick catches it", () => {
    const s = new SweetSamSoftware(0, undefined, {
      bees: [{ x: 96.5, y: flowerY, dir: "RIGHT", home: false }, held, held, held],
      player: { x: 104.2, y: flowerY, dir: "LEFT" },
    });
    s.update(NO_INPUT);
    expect(s.level.state()).toBe("DEATHWAIT");
  });

  test("eating a sleepy bee does not spare the bear from an awake bee in the same tile", () => {
    const s = new SweetSamSoftware(0, undefined, {
      bees: [
        { x: 100, y: flowerY, dir: "LEFT", home: false, blueFrames: 200 },
        { x: 100, y: flowerY, dir: "LEFT", home: false },
        held,
        held,
      ],
      player: { x: 100, y: flowerY, dir: "LEFT" },
    });
    s.update(NO_INPUT);
    expect(s.level.state()).toBe("DEATHWAIT");
  });
});
