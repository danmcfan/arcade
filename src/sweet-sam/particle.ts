// Port of the Go Sweet Sam minigame's particle.go (docs/port-notes.md gives its old Go name).

import type { Direction } from "../engine/input.ts";
import * as rng from "../engine/rng.ts";
import type { PremulColor, Surface } from "../engine/surface.ts";
import { framesPerSecond } from "./constants.ts";
import { sweetie, type SweetieLetter } from "../ui/sweetie16.ts";

export const maxParticles = 300;

export const particleSize = 3;
export const particleBurstBeeEatenCount = 14;
export const particleBurstPlayerEatenCount = 25;

/** An opaque particle colour from the palette (Go's particle colours were not Sweetie 16). */
function opaque(letter: SweetieLetter): Readonly<PremulColor> {
  const n = Number.parseInt(sweetie[letter].slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 255 };
}

/** Sweetie 16 cyan — burst when the player eats a bee. */
export const particleColorCyan: Readonly<PremulColor> = opaque("c");
/** Sweetie 16 red — burst when a bee eats the player. */
export const particleColorRed: Readonly<PremulColor> = opaque("r");

const amber = opaque("o");
const honey = opaque("y");
export class Particle {
  x = 0;
  y = 0;
  /** Pixels per tick. */
  vx = 0;
  vy = 0;
  color: Readonly<PremulColor> = { r: 0, g: 0, b: 0, a: 0 };
  lifeTicks = 0;
  maxLifeTicks = 0;
  active = false;
}

/**
 * Recycles a fixed pool of particles. Go's 3×3 white `pixel` image is drawn
 * with `Surface.fillPremul` instead (D15), so nothing is created here.
 */
export class ParticleSystem {
  private readonly random = rng.effects();
  readonly pool: Particle[] = Array.from({ length: maxParticles }, () => new Particle());

  /** Creates a cluster of particles at the given playfield coordinates. */
  spawnBurst(x: number, y: number, col: Readonly<PremulColor>, count: number, travel?: Direction): void {
    if (count <= 0) {
      return;
    }

    let spawned = 0;
    for (const p of this.pool) {
      if (p.active) {
        continue;
      }

      const spread = this.random();
      const angle =
        travel === undefined
          ? spread * 2 * Math.PI
          : { RIGHT: Math.PI, LEFT: 0, UP: Math.PI / 2, DOWN: -Math.PI / 2 }[travel] + (spread - 0.5) * 1.65;
      const speed = (50.0 + this.random() * 100.0) / framesPerSecond;

      p.x = x;
      p.y = y;
      // Math.cos/sin may differ from Go's in the last ulp (fact 3); positions are draw-only.
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.color = travel === undefined ? col : spawned % 3 === 0 ? amber : honey;
      if (travel !== undefined) {
        p.x += Math.cos(angle) * 5;
        p.y += Math.sin(angle) * 5;
      }
      p.maxLifeTicks = 18 + Math.trunc(this.random() * 24); // ~0.3–0.7s at 60 ticks/s
      p.lifeTicks = p.maxLifeTicks;
      p.active = true;

      spawned++;
      if (spawned >= count) {
        break;
      }
    }
  }

  /** Advances physics for all active particles. Call once per game tick. */
  update(): void {
    for (const p of this.pool) {
      if (!p.active) {
        continue;
      }

      p.lifeTicks--;
      if (p.lifeTicks <= 0) {
        p.active = false;
        continue;
      }

      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.95;
      p.vy *= 0.95;
    }
  }

  /** Snapshot helper (`particlesActive`): count of active pool entries. */
  activeCount(): number {
    let n = 0;
    for (const p of this.pool) {
      if (p.active) n++;
    }
    return n;
  }

  /** Renders active particles using bufX/bufY so they move with camera shake. */
  draw(screen: Surface, bufX: number, bufY: number): void {
    for (const p of this.pool) {
      if (!p.active) {
        continue;
      }

      const alpha = p.lifeTicks / p.maxLifeTicks;
      const size = p.color === honey || p.color === amber ? Math.ceil(alpha * 2) : particleSize;
      const half = size / 2;
      // A white pixel scaled by a premultiplied RGBA is exactly a premultiplied fill (D15).
      screen.fillPremul(p.x - half + bufX, p.y - half + bufY, size, size, {
        r: p.color.r,
        g: p.color.g,
        b: p.color.b,
        a: Math.trunc(alpha * 255), // Go uint8(alpha * 255)
      });
    }
  }
}
