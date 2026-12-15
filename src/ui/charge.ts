import { imagePrizes } from "../engine/assets.ts";
import { sub } from "../engine/image.ts";
import type { Surface } from "../engine/surface.ts";
import { prizeGreyY, prizeRects } from "./prizeArt.ts";
import { sweetie } from "./sweetie16.ts";

/** A lit icon means ready. A spent charge shows its progress underneath. */
export function drawCharge(
  screen: Surface,
  id: "smokeBomb" | "firecracker",
  x: number,
  y: number,
  ready: boolean,
  progress: number,
): void {
  const r = prizeRects[id];
  const top = ready ? 0 : prizeGreyY;
  screen.draw(sub(imagePrizes, r.x, top, r.x + r.w, top + r.h), x, y);
  screen.fillRect(x - 2, y + 9, 12, 1, sweetie.d);
  screen.fillRect(x - 2, y + 9, ready ? 12 : Math.round(12 * Math.min(1, progress)), 1, ready ? sweetie.g : sweetie.y);
}
