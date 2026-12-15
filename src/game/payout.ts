// The wallet has settled the run already. Keep its score visible while tickets roll in.
import { bootReels, digits6, newDigitReels, syncAndTick } from "../ui/digitReel.ts";
import type { PayoutSnapshot } from "./snapshot.ts";

/** Longer than one reel turn. The first three tickets click individually. */
export const ticksPerTicket = 20;
const batches = 5;
export class Payout {
  readonly score: number;
  readonly total: number;
  readonly freePlay: boolean;
  tickets = 0;
  counting: boolean;
  done = false;
  replay = false;
  readonly ticketReels = newDigitReels();
  private elapsed = 0;
  record: "NEW BEST" | "HOUSE BEATEN" | null = null;
  stamped = false;
  finalWin = false;

  constructor(score: number, total: number, freePlay: boolean) {
    this.score = score;
    this.total = total;
    this.freePlay = freePlay;
    this.counting = total > 0;
  }

  /** Returns true for each audible batch. Space skips, then confirms the selected destination. */
  step(space: boolean): boolean {
    if (space) {
      if (this.counting) {
        this.tickets = this.total;
        bootReels(this.ticketReels, this.total);
        this.counting = false;
      } else this.done = true;
      return false;
    }
    if (!this.counting) return false;
    const prev = this.tickets;
    const turn = Math.floor(++this.elapsed / ticksPerTicket);
    if (turn <= 3) this.tickets = Math.min(turn, this.total);
    else if (this.total > 3) {
      const progress = Math.min(1, (turn - 3) / batches);
      this.tickets = 3 + Math.ceil((this.total - 3) * progress * progress);
    }
    syncAndTick(this.ticketReels, digits6(this.tickets));
    this.counting = this.tickets < this.total || this.ticketReels.some((r) => r.active);
    return prev !== this.tickets;
  }

  snapshot(): PayoutSnapshot {
    return {
      score: this.score,
      tickets: this.tickets,
      total: this.total,
      freePlay: this.freePlay,
      counting: this.counting,
      ...(this.replay ? { replay: true } : {}),
    };
  }
}
