// The title inside a cabinet uses its own bezel, mark and mascot. All motion
// samples time since entry, independently of the game's physics, audio and RNG.
import { imageMarquees, imagePortraits } from "../engine/assets.ts";
import { sub } from "../engine/image.ts";
import type { Surface } from "../engine/surface.ts";
import { cabinetWidth, drawOnScreen } from "../ui/cabinet.ts";
import { marqueeHeight, marqueeWidth } from "../ui/marqueeArt.ts";
import { portraitIndex, portraitSize } from "../ui/portraitArt.ts";
import { sweetie } from "../ui/sweetie16.ts";
import { drawTextCentered } from "../ui/text.ts";
import { minigame } from "./minigames.ts";
import type { SoftwareName } from "./software.ts";

export const cabinetTitleTicks = 144;
const centre = cabinetWidth / 2;
const accents = { brassMonkey: sweetie.g, sweetSam: sweetie.y, firefly: sweetie.c };

function glint(s: Surface, x: number, y: number, tick: number, ink: string): void {
  const size = Math.max(0, 4 - Math.trunc(Math.abs((tick % 74) - 37) / 3));
  if (size > 0) {
    s.fillRect(x - size, y, 2 * size + 1, 1, ink);
    s.fillRect(x, y - size, 1, 2 * size + 1, ink);
  }
  s.fillRect(x, y, 1, 1, size > 0 ? sweetie.w : sweetie.m);
}

function backdrop(s: Surface, name: SoftwareName, tick: number): void {
  const ink = accents[name];
  s.fillRect(8, 8, 224, 288, sweetie.k);
  for (let i = 0; i < 36; i++) {
    const x = 12 + ((i * 71) % 216);
    const y = 13 + ((i * 43) % 188);
    glint(s, x, y, tick + i * 23, ink);
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const width = 34 - j * 9;
      const x = side === 1 ? 223 - width : 17;
      const y = 120 + 9 * j;
      s.fillRect(x, y, width, 3, sweetie.n);
      const phase = Math.floor(tick / 4) % 14;
      s.fillRect(x, y, width, 1, phase === j ? sweetie.w : ink);
    }
  }
}

export function drawCabinetTitle(screen: Surface, name: SoftwareName, tick: number): void {
  const game = minigame(name);
  const ink = accents[name];
  const index = portraitIndex[name];
  screen.draw(game.cabinetStrip, 0, 0);
  drawOnScreen(screen, () => {
    backdrop(screen, name, tick);
    const sy = index * marqueeHeight;
    screen.draw(sub(imageMarquees, 0, sy, marqueeWidth, sy + marqueeHeight), centre - marqueeWidth / 2, 20);
    glint(screen, 34, 29, tick + 15, ink);
    glint(screen, 207, 59, tick + 51, ink);
    const sx = index * portraitSize;
    const top = 69 + Math.round(3 * Math.sin((tick * Math.PI) / 36));
    screen.draw(sub(imagePortraits, sx, 0, sx + portraitSize, portraitSize), centre - portraitSize, top, { scale: 2 });
    screen.fillRect(89, 202, 62, 2, sweetie.d);
    screen.fillRect(99, 204, 42, 1, sweetie.d);
    drawTextCentered(screen, "STAMP GOAL", centre, 218, "blue");
    drawTextCentered(screen, game.stampGoal, centre, 232);
    const prompt = "PRESS SPACE";
    drawTextCentered(screen, prompt, centre, 261, "yellow");
    const d = 51 + Math.round(2 * Math.cos((tick * Math.PI) / 18));
    drawTextCentered(screen, ">", centre - d, 261);
    drawTextCentered(screen, "<", centre + d, 261);
    screen.fillRect(68, 280, 104, 2, sweetie.d);
    screen.fillRect(68, 280, Math.ceil((104 * (cabinetTitleTicks - tick)) / cabinetTitleTicks), 2, ink);
  });
}
