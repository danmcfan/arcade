import { cabinetTitleTicks } from "./cabinetTitle.ts";
import { afterEach, describe, expect, test } from "bun:test";
import { sounds as soundTable } from "../engine/assets.ts";
import { addSoundListener, type SoundEvent } from "../engine/audio.ts";
import { makeSolid, type Sprite } from "../engine/image.ts";
import { NO_INPUT, type Input } from "../engine/input.ts";
import * as rng from "../engine/rng.ts";
import { defined } from "../engine/defined.testutil.ts";
import type { Surface } from "../engine/surface.ts";
import { Game, type Progress } from "./game.ts";
import type { GameSnapshot, BrassMonkeySnapshot, SoftwareSnapshot } from "./snapshot.ts";
import { fakeBrassMonkeySnapshot } from "./snapshot.testutil.ts";
import type { FixedViewport, Software, SoftwareName } from "./software.ts";
import type { PrizeId } from "../arcade/prizes.ts";
import { changeMachineRect } from "../arcade/changeMachine.ts";
import { houseHighScores, noHighScores } from "../arcade/wallet.ts";

class FakeSoftware implements Software {
  updates: Input[] = [];
  draws: [Surface, number][] = [];
  over = false;
  points = 0;
  readonly name: SoftwareName;
  readonly highScore: number;
  private readonly bg: Sprite;
  readonly prizes: readonly PrizeId[];

  constructor(name: SoftwareName, highScore: number, bg: Sprite, prizes: readonly PrizeId[] = []) {
    this.name = name;
    this.highScore = highScore;
    this.bg = bg;
    this.prizes = prizes;
  }
  background(): Sprite {
    return this.bg;
  }
  update(i: Input): void {
    this.updates.push(i);
  }
  readonly jumps: number[] = [];
  jumpTo(stage: number): void {
    this.jumps.push(stage);
  }
  readonly scores: number[] = [];
  scoreTo(score: number): void {
    this.scores.push(score);
  }
  draw(screen: Surface, buffer: number): void {
    this.draws.push([screen, buffer]);
  }
  gameOver(): boolean {
    return this.over;
  }
  score(): number {
    return this.points;
  }
  snapshot(): SoftwareSnapshot {
    const s: BrassMonkeySnapshot = { ...fakeBrassMonkeySnapshot, x: this.updates.length };
    return s;
  }
}

class FakeFixed extends FakeSoftware implements FixedViewport {
  fixedViewportSize(): [number, number] {
    return [240, 304];
  }
}

/** Fake factory: sweetSam is a FixedViewport, the others stay plain Software (224x288 / 224x256 background) so the margin path stays covered. */
interface Fakes {
  built: FakeSoftware[];
  factory: (name: SoftwareName, highScore: number, prizes: readonly PrizeId[]) => Software;
}

interface Harness extends Fakes {
  game: Game;
}

function fakes(): Fakes {
  const built: FakeSoftware[] = [];
  const factory = (name: SoftwareName, highScore: number, prizes: readonly PrizeId[]): Software => {
    let sw: FakeSoftware;
    if (name === "sweetSam") {
      soundTable.sweetStart.rewind();
      soundTable.sweetStart.play();
      sw = new FakeFixed(name, highScore, makeSolid(224, 288, "#000"), prizes);
    } else if (name === "firefly") {
      sw = new FakeSoftware(name, highScore, makeSolid(224, 288, "#000"), prizes);
    } else {
      sw = new FakeSoftware(name, highScore, makeSolid(224, 256, "#000"), prizes);
    }
    built.push(sw);
    return sw;
  };
  return { built, factory };
}

const games: Game[] = [];
function newGame(initial: SoftwareName | null = null, restore?: Progress): Harness {
  const f = fakes();
  const game = new Game(initial, { createSoftware: f.factory, ...(restore ? { restore } : {}) });
  games.push(game);
  return { game, ...f };
}
afterEach(() => {
  for (const g of games.splice(0)) g.dispose();
});

function input(keys: Partial<Input> = {}): Input {
  return { ...NO_INPUT, ...keys };
}
function run(game: Game, ticks: number, keys: Partial<Input> = {}): void {
  for (let t = 0; t < ticks; t++) game.step(input(keys));
}
function snap(game: Game): GameSnapshot {
  return game.snapshot();
}
/** From spawn, walk up to the Sweet Sam cabinet and press Space. */
function enterSweetSam(game: Game): void {
  run(game, 31, { up: true });
  game.step(input({ up: true, space: true }));
}
/** From spawn, walk to the Brass Monkey cabinet and press Space. */
function enterBrassMonkey(game: Game): void {
  run(game, 31, { up: true });
  run(game, 40, { left: true });
  game.step(input({ up: true, space: true }));
}

describe("jumpTo", () => {
  test("jumps the running minigame to a stage", () => {
    const { game, built } = newGame();
    enterSweetSam(game);
    game.jumpTo(5);
    expect(built[0]?.jumps).toEqual([5]);
  });

  test("throws in the hub, with no minigame to jump", () => {
    const { game } = newGame();
    expect(() => {
      game.jumpTo(2);
    }).toThrow();
  });
});

describe("scoreTo", () => {
  test("sets the running minigame's score", () => {
    const { game, built } = newGame();
    enterSweetSam(game);
    game.scoreTo(19_990);
    expect(built[0]?.scores).toEqual([19_990]);
  });

  test("throws in the hub, with no minigame to score", () => {
    const { game } = newGame();
    expect(() => {
      game.scoreTo(100);
    }).toThrow();
  });
});

describe("snapshot", () => {
  test("hub snapshot has exactly the §4.3 game keys", () => {
    rng.seed(42);
    const { game } = newGame();
    game.step(input({ left: true }));
    expect(snap(game)).toEqual({
      tick: 1,
      rng: rng.state(),
      debug: false,
      software: null,
      arcade: {
        player: { x: 79, y: 92, dir: "LEFT", frame: 0.1 },
        melodyPlaying: false,
        faced: null,
        notice: null,
        title: null,
        highScores: noHighScores,
        tokens: 5,
        tickets: 0,
      },
      run: null,
      menu: null,
      cursor: 0,
      payout: null,
      sw: null,
      // The hub song starts on the first tick in the hub.
      sounds: ["play:hub"],
    });
  });

  test("name is game; tick counts steps", () => {
    const { game } = newGame();
    expect(game.name).toBe("game");
    run(game, 5);
    expect(snap(game).tick).toBe(5);
  });

  test("sounds hold only the events of the latest tick", () => {
    const { game } = newGame();
    run(game, 31, { up: true }); // reaches the Sweet Sam cabinet on tick 25
    expect(snap(game).sounds).toEqual([]);
    game.step(input({ left: true }));
    expect(snap(game).sounds).toEqual(["pause:attractSweet", "rewind:attractSweet"]);
    game.step(input());
    expect(snap(game).sounds).toEqual([]);
  });

  test("the snapshot carries the title and melody state", () => {
    const { game } = newGame();
    run(game, 25, { up: true });
    const s = snap(game);
    expect(s.sounds).toEqual(["play:attractSweet", "rewind:screenOn", "play:screenOn"]);
    expect(s.arcade.melodyPlaying).toBe(true);
    expect(s.arcade.title).toBe("sweet");
  });

  test("inside a software, sw is that software's snapshot", () => {
    const { game } = newGame();
    enterBrassMonkey(game);
    run(game, cabinetTitleTicks + 3);
    const s = snap(game);
    expect(s.software).toBe("brassMonkey");
    expect(s.sw).toEqual({ ...fakeBrassMonkeySnapshot, x: 3 });
  });
});

describe("createGame(software): tick 1 is a hub tick", () => {
  test("construction sounds land in tick 1; the hub moves on tick 1; the software runs from tick 2", () => {
    const { game, built } = newGame("sweetSam");
    expect(built.map((b) => b.name)).toEqual(["sweetSam"]);
    expect(built[0]?.highScore).toBe(0);

    game.step(input({ left: true }));
    let s = snap(game);
    expect(s.sounds).toEqual(["rewind:sweetStart", "play:sweetStart"]);
    expect(s.software).toBe("sweetSam");
    expect(s.arcade.player.x).toBe(79); // the hub consumed tick 1's input
    expect(built[0]?.updates).toEqual([]);

    game.step(input({ right: true }));
    s = snap(game);
    expect(s.sounds).toEqual([]);
    expect(s.arcade.player.x).toBe(79);
    expect(built[0]?.updates).toEqual([input({ right: true })]);
  });

  test("without a software, nothing is built up front", () => {
    const { built } = newGame();
    expect(built).toEqual([]);
  });
});

/** Every sound event while `play` runs. */
function soundsDuring(play: () => void): SoundEvent[] {
  const events: SoundEvent[] = [];
  const off = addSoundListener((e) => {
    events.push(e);
  });
  play();
  off();
  return events;
}

describe("the hub song", () => {
  test("plays in the hub, pauses in a minigame and plays on after it", () => {
    const { game } = newGame();
    expect(
      soundsDuring(() => {
        run(game, 30);
      }),
    ).toEqual(["play:hub"]);
    expect(
      soundsDuring(() => {
        enterSweetSam(game);
      }).filter((e) => e.endsWith(":hub")),
    ).toEqual(["pause:hub"]);
    expect(
      soundsDuring(() => {
        quitGame(game);
      }).filter((e) => e.endsWith(":hub")),
    ).toEqual(["play:hub"]);
  });

  test("keeps playing under the prize counter menu", () => {
    const { game } = newGame();
    game.step(input());
    expect(
      soundsDuring(() => {
        run(game, 4, { down: true, space: true });
      }).filter((e) => e.endsWith(":hub")),
    ).toEqual([]);
    expect(snap(game).menu).toBe("prizeCounter");
  });

  test("pauseAudio and resumeAudio pause and play it and the faced cabinet; stopAudio rewinds both", () => {
    const { game } = newGame();
    run(game, 25, { up: true });
    expect(
      soundsDuring(() => {
        game.pauseAudio();
      }),
    ).toEqual(["pause:hub", "pause:attractSweet"]);
    expect(
      soundsDuring(() => {
        game.resumeAudio();
      }),
    ).toEqual(["play:hub", "play:attractSweet"]);
    expect(
      soundsDuring(() => {
        game.stopAudio();
      }),
    ).toEqual(["pause:hub", "rewind:hub", "pause:attractSweet", "rewind:attractSweet"]);
  });
});

describe("entering and leaving software", () => {
  test("Space at a cabinet hands its software to the Game on the same tick", () => {
    const { game, built } = newGame();
    enterSweetSam(game);
    const s = snap(game);
    expect(s.software).toBe("sweetSam");
    expect(s.sounds).toEqual([
      "pause:attractSweet",
      "rewind:attractSweet",
      "rewind:sweetStart",
      "play:sweetStart",
      "pause:hub",
    ]);
    expect(s.cabinetTitleTick).toBe(0);
    run(game, cabinetTitleTicks - 1, { space: true });
    expect(snap(game).cabinetTitleTick).toBe(cabinetTitleTicks - 1);
    game.step(input());
    expect(snap(game).cabinetTitleTick).toBeUndefined();
    expect(built[0]?.updates).toEqual([]);
    game.step(input({ left: true }));
    expect(built[0]?.updates).toEqual([input({ left: true })]);
    expect(snap(game).arcade.player.x).toBe(80); // hub frozen while the software runs
  });

  test("a fresh Space skips the title once, without a second charge or an action in play", () => {
    const { game, built } = newGame();
    enterSweetSam(game);
    game.step(input());
    game.step(input({ space: true }));
    expect(snap(game).cabinetTitleTick).toBeUndefined();
    expect(snap(game).arcade.tokens).toBe(4);
    game.step(input({ space: true }));
    expect(built[0]?.updates).toEqual([NO_INPUT]);
    game.step(input());
    game.step(input({ space: true }));
    expect(built[0]?.updates.at(-1)?.space).toBe(true);
  });

  test("Escape in the hub does nothing special", () => {
    const { game } = newGame();
    game.step(input());
    game.step(input({ escape: true, left: true }));
    const s = snap(game);
    expect(s.sounds).toEqual([]);
    expect(s.arcade.player.x).toBe(79);
  });

  test("Escape does not take the score as a high score", () => {
    const { game, built } = newGame();
    enterSweetSam(game);
    const sw = built[0];
    if (sw === undefined) throw new Error("sweetSam not built");
    sw.points = 500;
    quitGame(game);
    expect(snap(game).arcade.highScores.sweetSam).toBe(0);
  });

  test("a direct start (game.New(software)) that ends goes straight back to the hub: no payout", () => {
    const { game, built } = newGame("sweetSam");
    game.step(input());
    const first = defined(built[0]);
    first.points = 500;
    first.over = true;
    game.step(input());
    const s = snap(game);
    expect(s.software).toBeNull();
    expect(s.menu).toBeNull();
    expect(s.arcade.highScores.sweetSam).toBe(500);
    expect([s.arcade.tokens, s.arcade.tickets]).toEqual([5, 0]);
    expect(first.updates.length).toBe(1);
  });

  test("on gameOver its machine's player high score becomes max(high score, score); unbeaten, the next run shows the house HI", () => {
    const { game, built } = newGame();
    enterSweetSam(game);
    const first = built[0];
    if (first === undefined) throw new Error("sweetSam not built");
    first.points = 500;
    run(game, cabinetTitleTicks + 2);
    expect(snap(game).arcade.highScores.sweetSam).toBe(0); // not over yet
    first.over = true;
    game.step(input());
    let s = snap(game);
    expect(s.arcade.highScores.sweetSam).toBe(500);
    expect(first.updates.length).toBe(3); // updated on the game-over tick
    closePayout(game);

    // A lower score does not lower it; 500 does not beat the house, so the next run shows the house high score.
    game.step(input({ space: true, up: true }));
    const second = built[1];
    if (second === undefined) throw new Error("second sweetSam not built");
    expect(second.highScore).toBe(houseHighScores.sweetSam);
    run(game, cabinetTitleTicks);
    second.points = 200;
    second.over = true;
    game.step(input());
    s = snap(game);
    expect(s.arcade.highScores.sweetSam).toBe(500);
  });
});

/** Tap a key: one tick held, one released. */
function tap(game: Game, key: keyof Input): void {
  game.step(input({ [key]: true }));
  game.step(input());
}
/** From a running minigame: Esc, Down, Down, Space (Quit game). */
function quitGame(game: Game): void {
  tap(game, "escape");
  tap(game, "down");
  tap(game, "down");
  tap(game, "space");
}
/** In the payout: Space (skip), Space (close). */
function closePayout(game: Game): void {
  tap(game, "space");
  tap(game, "space");
}
/** Sound events heard while `fn` runs. */
function heard(game: Game, fn: () => void): string[] {
  const out: string[] = [];
  const before = snap(game).tick;
  const all: string[][] = [];
  const step = game.step.bind(game);
  game.step = (i: Input): void => {
    step(i);
    all.push(snap(game).sounds);
  };
  try {
    fn();
  } finally {
    game.step = step;
  }
  for (const s of all) out.push(...s);
  expect(snap(game).tick).toBeGreaterThanOrEqual(before);
  return out;
}

const minigameSoundPauses: SoundEvent[] = [
  "pause:sweetStart",
  "pause:sweetChompHigh",
  "pause:sweetChompLow",
  "pause:sweetSmoke",
  "pause:sweetBee",
  "pause:sweetFlower",
  "pause:sweetDeath",
  "pause:sweetClear",
  "pause:spark",
  "pause:mothHit",
  "pause:waspHit",
  "pause:owlHurt",
  "pause:owlKill",
  "pause:dive",
  "pause:lifeLost",
  "pause:beam",
  "pause:capture",
  "pause:rescue",
  "pause:stage",
  "pause:extraLife",
  "pause:badgeTick",
  "pause:fireflyStart",
  "pause:monkeyGirder",
  "pause:monkeyConveyor",
  "pause:monkeyWrench",
];

// The pause menu and payout themselves are tested on MinigameRun (minigameRun.test.ts); these cover the Game around them.
describe("minigame pause menu", () => {
  test("Esc opens it over the minigame: no update that tick, the tick still counts, sounds pause", () => {
    const { game, built } = newGame();
    enterSweetSam(game);
    run(game, cabinetTitleTicks + 3);
    const tick = snap(game).tick;
    game.step(input({ escape: true, left: true }));
    const s = snap(game);
    expect(s.menu).toBe("paused");
    expect(s.cursor).toBe(0);
    expect(s.software).toBe("sweetSam");
    expect(s.sw).not.toBeNull();
    expect(s.tick).toBe(tick + 1);
    expect(s.sounds).toEqual(["rewind:select", "play:select", ...minigameSoundPauses]);
    expect(built[0]?.updates.length).toBe(3);
    expect(game.inHub()).toBe(false);
  });

  test("Quit game returns to the hub: the token stays spent, no tickets, no payout", () => {
    const { game, built } = newGame();
    enterSweetSam(game);
    expect(snap(game).arcade.tokens).toBe(4);
    defined(built[0]).points = 900;
    tap(game, "escape");
    tap(game, "down");
    tap(game, "down");
    game.step(input({ space: true }));
    let s = snap(game);
    expect(s.software).toBeNull();
    expect(s.menu).toBeNull();
    expect(s.payout).toBeNull();
    expect([s.arcade.tokens, s.arcade.tickets, s.arcade.highScores.sweetSam]).toEqual([4, 0, 0]);
    expect(game.inHub()).toBe(true);
    // Still facing the cabinet with Space held: it does not start again until Space is pressed anew.
    run(game, 5, { space: true, up: true });
    expect(snap(game).software).toBeNull();
    game.step(input({ up: true }));
    game.step(input({ space: true, up: true }));
    s = snap(game);
    expect(s.software).toBe("sweetSam");
    expect(s.arcade.tokens).toBe(3);
  });
});

function endRun(
  points: number,
  tokens = 5,
  highScores = noHighScores,
  arcadeWon = false,
): Harness & { sw: FakeSoftware } {
  const g = newGame(null, {
    highScores,
    tokens,
    tickets: 0,
    arcadeWon,
    prizes: [],
    player: { x: 80, y: 92, dir: "DOWN" },
  });
  enterSweetSam(g.game);
  run(g.game, cabinetTitleTicks);
  const sw = defined(g.built[0]);
  sw.points = points;
  sw.over = true;
  g.game.step(input());
  return { ...g, sw };
}

describe("payout", () => {
  test("replay opens the same cabinet, spending only an available token", () => {
    for (const tokens of [0, 1, 2]) {
      const { game, built } = endRun(3550, tokens);
      if (tokens > 0) tap(game, "space");
      tap(game, "right");
      expect(snap(game).payout?.replay).toBe(true);
      game.step(input({ space: true }));
      expect(snap(game).arcade.tokens).toBe(0);
      expect(snap(game).menu).toBeNull();
      expect(snap(game).run).toBe(tokens === 2 ? "paid" : "free");
      expect(snap(game).cabinetTitleTick).toBeUndefined();
      expect(built).toHaveLength(2);
      game.step(input({ space: true }));
      expect(snap(game).arcade.tickets).toBe(tokens === 0 ? 0 : 14);
    }
  });
  test("a run ending with 3550 opens the payout over the minigame and adds 14 tickets", () => {
    const { game, sw } = endRun(3550);
    let s = snap(game);
    expect(s.menu).toBe("payout");
    expect(s.software).toBe("sweetSam");
    expect(s.run).toBe("paid");
    expect(s.arcade.highScores.sweetSam).toBe(3550);
    expect(s.arcade.tickets).toBe(14);
    expect(s.payout).toEqual({ score: 3550, tickets: 0, total: 14, freePlay: false, counting: true });
    expect(game.inHub()).toBe(false);
    expect(game.layout()).toEqual([240, 304]);
    const sounds = heard(game, () => {
      run(game, 14 * 20 + 40);
    });
    expect(sounds.filter((e) => e === "play:ticket")).toHaveLength(8);
    s = snap(game);
    expect(s.payout).toEqual({ score: 3550, tickets: 14, total: 14, freePlay: false, counting: false });
    expect(sw.updates.length).toBe(1); // never updated after the game over
  });

  test("Space skips to the totals, Space again returns to the hub with the tickets", () => {
    const { game } = endRun(3550);
    run(game, 30);
    tap(game, "space");
    let s = snap(game);
    expect(s.menu).toBe("payout");
    expect(s.payout).toMatchObject({ score: 3550, tickets: 14, counting: false });
    game.step(input({ space: true, up: true }));
    s = snap(game);
    expect(s.menu).toBeNull();
    expect(s.software).toBeNull();
    expect(s.payout).toBeNull();
    expect(s.arcade.tickets).toBe(14);
    expect(game.inHub()).toBe(true);
    expect(game.layout()).toEqual([192, 176]);
    run(game, 3, { space: true, up: true });
    expect(snap(game).software).toBeNull(); // the closing Space does not start the cabinet again
  });
});

/** A hub with these counts; the player walks down to the counter and presses Space. */
function atCounter(tokens: number, tickets: number): Harness {
  const g = newGame(null, {
    highScores: noHighScores,
    tokens,
    tickets,
    arcadeWon: false,
    prizes: [],
    player: { x: 80, y: 92, dir: "DOWN" },
  });
  run(g.game, 3, { down: true });
  g.game.step(input({ down: true, space: true }));
  g.game.step(input());
  return g;
}

function wallet(game: Game): { tokens: number; tickets: number } {
  const a = snap(game).arcade;
  return { tokens: a.tokens, tickets: a.tickets };
}

/** Each prize's shelf cell (row * 3 + column): a column per cabinet in hub order, cheapest at the top. */
const shelfCell: Record<PrizeId, number> = {
  pocketWatch: 0,
  sleepyBees: 1,
  wings: 2,
  springBoots: 3,
  runningShoes: 4,
  glowStick: 5,
  umbrella: 6,
  smokeBomb: 7,
  firecracker: 8,
};
/** The cursor on CLOSE, the row below the shelf. */
const closeCursor = 9;

/** The prize counter with the cursor on prize `id`. */
function atPrize(tickets: number, id: PrizeId, prizes: PrizeId[] = []): Harness {
  const g = newGame(null, {
    highScores: noHighScores,
    tokens: 5,
    tickets,
    prizes,
    arcadeWon: false,
    player: { x: 80, y: 92, dir: "DOWN" },
  });
  run(g.game, 3, { down: true });
  g.game.step(input({ down: true, space: true }));
  g.game.step(input());
  const cell = shelfCell[id];
  tap(g.game, "up"); // CLOSE up: the bottom of the right column
  tap(g.game, "right"); // round to the bottom of the left column
  for (let row = 2; row > Math.trunc(cell / 3); row--) tap(g.game, "up");
  for (let col = 0; col < cell % 3; col++) tap(g.game, "right");
  expect(snap(g.game).cursor).toBe(cell);
  return g;
}

describe("the arcade win", () => {
  /** Firefly and Brass Monkey beaten; Sweet Sam is the last house high score to beat. */
  const twoBeaten = { sweetSam: 0, firefly: houseHighScores.firefly + 1, brassMonkey: houseHighScores.brassMonkey + 1 };
  const beatSweetSam = houseHighScores.sweetSam + 100;

  test("beating the last house high score wins the arcade once the payout closes", () => {
    const { game } = endRun(beatSweetSam, 5, twoBeaten);
    expect(snap(game).arcade.arcadeWin).toBeUndefined(); // not during the payout
    closePayout(game);
    const s = snap(game);
    expect(s.software).toBeNull();
    expect(s.arcade.arcadeWin).toBe("banner");
    expect(game.progress().arcadeWon).toBe(true);
  });

  test("the win plays the victory jingle, with the hub song quiet until the banner closes", () => {
    const { game } = endRun(beatSweetSam, 5, twoBeaten);
    const atWin = soundsDuring(() => {
      closePayout(game);
    });
    expect(atWin.filter((e) => e.endsWith(":victory"))).toEqual(["rewind:victory", "play:victory"]);
    expect(atWin.filter((e) => e.endsWith(":hub"))).toEqual([]);
    expect(
      soundsDuring(() => {
        run(game, 300);
      }).filter((e) => e.endsWith(":hub")),
    ).toEqual([]);
    expect(
      soundsDuring(() => {
        game.step(input({ space: true }));
        game.step(input());
      }).filter((e) => e.endsWith(":hub")),
    ).toEqual(["play:hub"]);
  });

  test("a run that leaves a machine unbeaten does not", () => {
    const { game } = endRun(houseHighScores.sweetSam, 5, twoBeaten);
    closePayout(game);
    expect(snap(game).arcade.arcadeWin).toBeUndefined();
    expect(game.progress().arcadeWon).toBe(false);
  });

  test("the banner holds, and the player stays put, until the action key", () => {
    const { game } = endRun(beatSweetSam, 5, twoBeaten);
    closePayout(game);
    const at = snap(game).arcade.player;
    run(game, 600, { left: true });
    let s = snap(game);
    expect(s.arcade.arcadeWin).toBe("banner");
    expect(s.arcade.player).toMatchObject({ x: at.x, y: at.y });
    game.step(input({ space: true }));
    expect(snap(game).arcade.arcadeWin).toBe("won");
    run(game, 5, { space: true, left: true });
    s = snap(game);
    expect(s.arcade.player.x).toBeLessThan(at.x);
    expect(s.menu).toBeNull(); // the Space that closed the banner opened nothing
  });

  test("beating a house high score again does nothing more", () => {
    const allBeaten = { ...twoBeaten, sweetSam: beatSweetSam };
    const { game } = endRun(beatSweetSam + 5000, 5, allBeaten, true);
    closePayout(game);
    expect(snap(game).arcade.arcadeWin).toBe("won");
  });

  test("Continue restores it, with no banner", () => {
    const g = newGame(null, {
      highScores: { ...twoBeaten, sweetSam: beatSweetSam },
      tokens: 5,
      tickets: 0,
      prizes: [],
      arcadeWon: true,
      player: { x: 80, y: 92, dir: "DOWN" },
    });
    expect(snap(g.game).arcade.arcadeWin).toBe("won");
    run(g.game, 3, { left: true });
    expect(snap(g.game).arcade.player.x).toBe(77);
  });

  test("a New game has not had it", () => {
    expect(snap(newGame().game).arcade.arcadeWin).toBeUndefined();
  });
});

describe("prize counter", () => {
  test("Space facing the counter opens its menu over the hub", () => {
    const { game, built } = newGame();
    run(game, 3, { down: true });
    const sounds = heard(game, () => {
      game.step(input({ space: true }));
    });
    const s = snap(game);
    expect(s.menu).toBe("prizeCounter");
    expect(s.cursor).toBe(closeCursor);
    expect(s.software).toBeNull();
    expect(s.run).toBeNull();
    expect(built).toEqual([]);
    expect(game.inHub()).toBe(false);
    expect(game.layout()).toEqual([192, 176]);
    expect(sounds).toEqual(["rewind:select", "play:select"]);
  });

  test("Space elsewhere in the hub does not open it", () => {
    const { game } = newGame();
    game.step(input({ space: true }));
    run(game, 20, { left: true });
    game.step(input({ space: true }));
    expect(snap(game).menu).toBeNull();
  });

  test("the hub stands still while the menu is open", () => {
    const { game } = atCounter(5, 0);
    const before = snap(game).arcade.player;
    run(game, 10, { left: true });
    expect(snap(game).arcade.player).toEqual(before);
  });

  test("Esc closes it and the hub carries on", () => {
    const { game } = atCounter(5, 0);
    tap(game, "escape");
    expect(snap(game).menu).toBeNull();
    expect(game.inHub()).toBe(true);
    game.step(input({ left: true }));
    expect(snap(game).arcade.player.x).toBe(79);
  });

  test("CLOSE closes it, and the Space that chose it does not open it again", () => {
    const { game } = atCounter(5, 0);
    expect(snap(game).cursor).toBe(closeCursor);
    run(game, 5, { space: true });
    expect(snap(game).menu).toBeNull();
    expect(snap(game).cursor).toBe(0);
    game.step(input());
    game.step(input({ space: true }));
    expect(snap(game).menu).toBe("prizeCounter");
  });

  test("Up and Down move within a cabinet's column, through CLOSE, with the move blip", () => {
    const { game } = atCounter(5, 0);
    tap(game, "up");
    tap(game, "right"); // the oil can, bottom of the left column
    const sounds = heard(game, () => {
      tap(game, "up");
    });
    expect(sounds).toEqual(["rewind:move", "play:move"]);
    const seen = [snap(game).cursor];
    for (let i = 0; i < 2; i++) {
      tap(game, "up");
      seen.push(snap(game).cursor);
    }
    expect(seen).toEqual([3, 0, closeCursor]);
    tap(game, "down");
    expect(snap(game).cursor).toBe(2);
    tap(game, "right");
    for (const want of [3, 6, closeCursor]) {
      tap(game, "down");
      expect(snap(game).cursor).toBe(want);
    }
  });

  test("the right column's foot is CLOSE, and Up from CLOSE climbs it", () => {
    const { game } = atCounter(5, 0);
    tap(game, "right");
    tap(game, "up");
    expect(snap(game).cursor).toBe(8);
    tap(game, "down");
    expect(snap(game).cursor).toBe(closeCursor);
  });

  test("Left and Right move between columns round the shelf, and stay on CLOSE", () => {
    const { game } = atCounter(5, 0);
    tap(game, "right");
    expect(snap(game).cursor).toBe(closeCursor);
    tap(game, "left");
    expect(snap(game).cursor).toBe(closeCursor);
    tap(game, "up"); // firecracker
    tap(game, "right"); // oil can
    const seen: number[] = [];
    for (let i = 0; i < 3; i++) {
      tap(game, "right");
      seen.push(snap(game).cursor);
    }
    expect(seen).toEqual([7, 8, 6]);
    tap(game, "left");
    expect(snap(game).cursor).toBe(8);
  });

  test("P pins a prize even when short, toggles it and clears on purchase", () => {
    const { game } = atPrize(2, "smokeBomb");
    tap(game, "pin");
    expect(game.progress().pin).toBe("smokeBomb");
    tap(game, "pin");
    expect(game.progress().pin).toBeUndefined();
    const rich = atPrize(50, "smokeBomb").game;
    tap(rich, "pin");
    tap(rich, "space");
    tap(rich, "pin");
    expect(rich.progress().pin).toBeUndefined();
    expect(rich.progress().tickets).toBe(0);
  });

  test("an owned prize can't be chosen: no sound, nothing taken", () => {
    const { game } = atPrize(200, "smokeBomb", ["smokeBomb"]);
    const sounds = heard(game, () => {
      tap(game, "space");
    });
    expect(sounds).toEqual([]);
    expect(snap(game).arcade).toMatchObject({ tickets: 200, prizes: ["smokeBomb"] });
  });

  test("Space on a prize the player can afford buys it: its price comes off once and it is owned", () => {
    const { game } = atPrize(85, "smokeBomb");
    const sounds = heard(game, () => {
      tap(game, "space");
    });
    expect(sounds).toEqual(["rewind:select", "play:select", "rewind:ticket", "play:ticket"]);
    expect(snap(game).arcade).toMatchObject({ tickets: 35, prizes: ["smokeBomb"] });
    expect(game.progress()).toMatchObject({ tickets: 35, prizes: ["smokeBomb"] });
    expect(snap(game).menu).toBe("prizeCounter");
  });

  test("an unaffordable prize can't be bought: the no sound, nothing taken", () => {
    const { game } = atPrize(399, "sleepyBees");
    const sounds = heard(game, () => {
      tap(game, "space");
    });
    expect(sounds).toEqual(["rewind:deny", "play:deny"]);
    expect(snap(game).arcade.tickets).toBe(399);
    expect(snap(game).arcade.prizes).toBeUndefined();
  });

  test("owned prizes go to every minigame the player starts, paid or free play", () => {
    const { game, built } = atPrize(85, "smokeBomb");
    tap(game, "space");
    tap(game, "escape");
    run(game, 40, { up: true });
    game.step(input({ up: true, space: true }));
    expect(snap(game)).toMatchObject({ software: "sweetSam", run: "paid" });
    expect(defined(built[0]).prizes).toEqual(["smokeBomb"]);

    const free = newGame(null, {
      highScores: noHighScores,
      tokens: 0,
      tickets: 0,
      arcadeWon: false,
      prizes: ["sleepyBees"],
      player: { x: 80, y: 92, dir: "UP" },
    });
    enterSweetSam(free.game);
    expect(snap(free.game).run).toBe("free");
    expect(defined(free.built[0]).prizes).toEqual(["sleepyBees"]);
  });

  test("a Firefly prize is bought the same way, and goes to the Firefly run", () => {
    const { game, built } = atPrize(85, "firecracker");
    tap(game, "space");
    expect(snap(game).arcade).toMatchObject({ tickets: 35, prizes: ["firecracker"] });
    expect(game.progress()).toMatchObject({ tickets: 35, prizes: ["firecracker"] });
    tap(game, "space");
    expect(snap(game).arcade.tickets).toBe(35);
    tap(game, "up"); // glow stick, 150: too few tickets
    expect(snap(game).cursor).toBe(shelfCell.glowStick);
    tap(game, "space");
    expect(snap(game).arcade).toMatchObject({ tickets: 35, prizes: ["firecracker"] });
    tap(game, "escape");
    run(game, 40, { up: true });
    run(game, 40, { right: true });
    game.step(input({ up: true, space: true }));
    expect(snap(game).software).toBe("firefly");
    expect(defined(built[0]).prizes).toEqual(["firecracker"]);
  });

  test("the menu offers no token: the shelf then CLOSE", () => {
    const { game } = atCounter(0, 3);
    tap(game, "up");
    tap(game, "down");
    expect(snap(game).cursor).toBe(closeCursor);
    tap(game, "down");
    expect(snap(game).cursor).toBe(2);
  });
});

/** A hub with `tokens` and `tickets`, the player facing the change machine. */
function atChangeMachine(tokens: number, tickets: number): Game {
  const { game } = newGame(null, {
    highScores: noHighScores,
    tokens,
    tickets,
    arcadeWon: false,
    prizes: [],
    player: {
      x: changeMachineRect.x - 20,
      y: changeMachineRect.y, // high enough to clear the prize desk's corner
      dir: "RIGHT",
    },
  });
  run(game, 20, { right: true });
  game.step(input());
  expect(snap(game).arcade.faced).toBe("changeMachine");
  return game;
}

describe("change machine", () => {
  test("each press trades 5 tickets for a token, and the counts update at once", () => {
    const game = atChangeMachine(2, 12);
    const sounds = heard(game, () => {
      tap(game, "space");
    });
    expect(wallet(game)).toEqual({ tokens: 3, tickets: 7 });
    expect(sounds).toEqual(["rewind:select", "play:select"]);
    expect(snap(game).menu).toBeNull();
    tap(game, "space");
    expect(game.progress()).toMatchObject({ tokens: 4, tickets: 2 });
  });

  test("with tokens left and too few tickets, a press gives the no sound and trades nothing", () => {
    const game = atChangeMachine(4, 2);
    const sounds = heard(game, () => {
      tap(game, "space");
    });
    expect(wallet(game)).toEqual({ tokens: 4, tickets: 2 });
    expect(sounds).toEqual(["rewind:deny", "play:deny"]);
  });

  test("the last-chance token pays for the next cabinet start", () => {
    const game = atChangeMachine(0, 3);
    tap(game, "space");
    expect(wallet(game)).toEqual({ tokens: 1, tickets: 0 });
    run(game, 24, { left: true });
    run(game, 40, { up: true });
    game.step(input({ up: true, space: true }));
    expect(snap(game)).toMatchObject({ software: "firefly", run: "paid", arcade: { tokens: 0, tickets: 0 } });
  });
});

describe("progress", () => {
  test("carries tokens and tickets, and restore brings them back", () => {
    const { game } = newGame();
    enterSweetSam(game);
    expect(game.progress()).toMatchObject({ tokens: 4, tickets: 0 });
    const restored = new Game(null, {
      createSoftware: fakes().factory,
      restore: {
        highScores: { ...noHighScores, sweetSam: 9 },
        tokens: 2,
        tickets: 31,
        arcadeWon: false,
        prizes: [],
        player: { x: 80, y: 92, dir: "UP" },
      },
    });
    games.push(restored);
    expect(snap(restored).arcade).toMatchObject({
      highScores: { ...noHighScores, sweetSam: 9 },
      tokens: 2,
      tickets: 31,
    });
  });

  test("a save from before the prize desk, standing where the desk now is, starts at the start position", () => {
    // (40, 100) was free floor beside the old counter; the desk now spans the floor there.
    const restored = new Game(null, {
      createSoftware: fakes().factory,
      restore: {
        highScores: noHighScores,
        tokens: 2,
        tickets: 0,
        arcadeWon: false,
        prizes: [],
        player: { x: 40, y: 100, dir: "LEFT" },
      },
    });
    games.push(restored);
    expect(snap(restored).arcade.player).toMatchObject({ x: 80, y: 92 });
  });

  test("carries owned prizes, and restore brings them back in catalogue order", () => {
    const { game } = newGame(null, {
      highScores: noHighScores,
      tokens: 5,
      tickets: 0,
      arcadeWon: false,
      prizes: ["wings", "sleepyBees", "firecracker", "smokeBomb"],
      player: { x: 80, y: 92, dir: "UP" },
    });
    expect(game.progress().prizes).toEqual(["smokeBomb", "sleepyBees", "firecracker", "wings"]);
    expect(snap(game).arcade.prizes).toEqual(["smokeBomb", "sleepyBees", "firecracker", "wings"]);
  });

  test("a fresh hub owns no prizes, and its snapshot has no prizes key", () => {
    const { game } = newGame();
    expect(game.progress().prizes).toEqual([]);
    expect("prizes" in snap(game).arcade).toBe(false);
  });

  test("a minigame started straight from game.New gets no prizes", () => {
    const { built } = newGame("sweetSam");
    expect(defined(built[0]).prizes).toEqual([]);
  });

  test("a saved position inside the prize counter keeps the start position", () => {
    const { game } = newGame(null, {
      highScores: noHighScores,
      tokens: 5,
      tickets: 0,
      arcadeWon: false,
      prizes: [],
      player: { x: 80, y: 100, dir: "LEFT" },
    });
    expect(snap(game).arcade.player).toMatchObject({ x: 80, y: 92, dir: "LEFT" });
  });
});

describe("debug mode and layout", () => {
  test("hub is 192x176", () => {
    const { game } = newGame();
    expect(game.layout()).toEqual([192, 176]);
  });

  test("Shift+P toggles debug (+120 width) and the tick continues", () => {
    const { game } = newGame();
    game.step(input({ shiftP: true, left: true }));
    expect(snap(game).debug).toBe(true);
    expect(snap(game).arcade.player.x).toBe(79);
    expect(game.layout()).toEqual([312, 176]);
    game.step(input({ shiftP: true }));
    expect(snap(game).debug).toBe(false);
    expect(game.layout()).toEqual([192, 176]);
  });

  const sizes: [SoftwareName, [number, number], [number, number]][] = [
    ["sweetSam", [240, 304], [360, 304]],
    ["firefly", [256, 320], [376, 320]],
    ["brassMonkey", [256, 288], [376, 288]],
  ];
  for (const [name, plain, debug] of sizes) {
    test(`${name} layout is ${plain.join("x")}, ${debug.join("x")} with debug`, () => {
      const { game } = newGame(name);
      game.step(input());
      expect(game.layout()).toEqual(plain);
      game.step(input({ shiftP: true }));
      expect(snap(game).debug).toBe(true);
      expect(game.layout()).toEqual(debug);
    });
  }

  test("Shift+P inside a software still updates the software that tick", () => {
    const { game, built } = newGame("brassMonkey");
    game.step(input());
    game.step(input({ shiftP: true }));
    expect(built[0]?.updates.length).toBe(1);
  });

  test("leaving a software restores the hub layout; the pause menu keeps the minigame's", () => {
    const { game } = newGame("firefly");
    game.step(input());
    expect(game.layout()).toEqual([256, 320]);
    tap(game, "escape");
    expect(game.layout()).toEqual([256, 320]);
    tap(game, "down");
    tap(game, "down");
    tap(game, "space");
    expect(game.layout()).toEqual([192, 176]);
  });
});

describe("dispose", () => {
  test("stops recording sounds", () => {
    const { game } = newGame();
    game.dispose();
    soundTable.sweetStart.play();
    game.step(input());
    expect(snap(game).sounds).toEqual([]);
  });
});
