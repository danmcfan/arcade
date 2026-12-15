# Pixel art

Every image in the game is pixel art, and ADR 0006 has it generated from source in the repo; some PNGs are still hand-made. Read this before you draw, redraw or spec art: how the owner steers it, where the source lives, how to draw less of it, how to look at it, and the bar it has to clear.

## Work it out with the owner

The issue's triage label decides who makes the artistic calls:

- **`ready-for-human`**: the owner wants to iterate. Every art change, new or redrawn, starts with the owner, before any art is committed. Ask which of the two modes below they want, and let their picks steer it.
- **`ready-for-agent`**: make the artistic calls yourself and ship the change without waiting for a pick. Still follow the issue's starting art, the source rules and the bar below, and tell the owner which choices you made and why, so they can ask for changes.

The two modes:

- **Prototype**: a few options for an asset, each built from the art the issue names to start from: its references, or the existing art. Put them in a variants file (`bun run pixel` has the format) under `out/pixel/variants/`, run `bun run pixel preview <file>` and publish the page with the Artifact tool. That link is how the owner sees prototypes. To play an option in the real game, `bun run pixel play <file>` serves the same page at http://localhost:3300 with a Play link on each option. A click builds that option into a copy of the working tree in the system temp folder and opens the game on its scene's `play` screen (`scripts/pixel-scenes.ts`). For the hub, Continue stands the player at the prize desk. The repo's source and assets are not touched.
- **Tweak**: small changes to an existing asset. Edit its rows in place, show the result with `bun run pixel before`, and adjust from the owner's notes.

The owner edits art in Aseprite. `bun run pixel export <path.ts:name>...` writes one PNG sheet to `out/aseprite/`: a row per export, its frames left to right. A record such as `src/sweet-sam/art.ts:bearWalk` is a row per entry, so a character's animations go on one sheet. It prints each row's frame count and size, for Aseprite's Import Sprite Sheet. The owner edits the sheet and saves it as a PNG of the same size. `bun run pixel import <png> <path.ts:name>...`, with the same exports in the same order, writes the rows back and runs `bun run art`; read the change with `git diff` and `bun run pixel before`. Only exports written out as rows can be imported: a derived export, such as `mirrorX(...)`, is edited at the rows it comes from.

When the owner picks, the picks are the brief either way: finish the change around them, and name them to the owner.

## Source

Art source is rows of Sweetie 16 letters, `.` blank. Every source uses the one letter map, `sweetie` in `src/ui/sweetie16.ts`. The font is the exception: its glyphs are `#` rows drawn in an ink colour.

| Art                                                   | Source                                                                                                          | Generator                         |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Font, title-card lettering                            | `src/ui/glyphs.ts` (`#` rows plus an ink colour); the cards are in `art/title-cards/`                           | `scripts/gen-ui-art.ts`           |
| Title logo, cabinet titles and portraits              | `src/ui/portraitArt.ts`, `src/ui/marqueeArt.ts` and `src/ui/titleArt.ts` (logo animated by `src/title/logo.ts`) | `scripts/gen-ui-art.ts`           |
| Hub room, cabinets, desk, player                      | `src/ui/hubArt.ts`, `deskArt.ts`, `employeeArt.ts`, `playerArt.ts`                                              | `scripts/gen-ui-art.ts`           |
| Scoreboard, menu icons, prizes, panel and card frames | `src/ui/tickerArt.ts`, `icons.ts`, `prizeArt.ts`, `panelArt.ts`                                                 | `scripts/gen-ui-art.ts`           |
| Arcade win: cake, trophy, balloons, confetti          | `src/ui/winArt.ts`                                                                                              | `scripts/gen-ui-art.ts`           |
| Firefly sprites and sky                               | `src/firefly/art.ts`                                                                                            | `scripts/gen-firefly-art.ts`      |
| Brass Monkey characters, items                        | `src/brass-monkey/art.ts`                                                                                       | `scripts/gen-brass-monkey-art.ts` |
| Sweet Sam maze, sprites, text                         | `src/sweet-sam/art.ts` (the maze as a tile map; the text in the Go game's lettering)                            | `scripts/gen-sweet-sam-art.ts`    |
| Cabinet strips                                        | `art/cabinet.png` (hand-drawn in Aseprite, `cabinet.ase`), recoloured by `art/cabinets.json`                    | `scripts/gen-cabinets.ts`         |

Each generator declares its outputs once (`imageOutput(file, width, height, render)`, `scripts/image-outputs.ts`), and `bun run art` (`scripts/gen-art.ts`) writes every PNG and the image table `src/engine/images.generated.ts` from them. A new image is a new declaration, then `bun run art`. Commit the source, the PNGs and the table together: `scripts/gen-art.test.ts` fails when they differ, or when `src/assets/images` holds a PNG nothing declares.

## Import before you draw

When the change touches art that already exists as a PNG, hand-made or not, or the issue names reference art, **import** it first: `bun run pixel rows <png>` (or `<png>#x,y,w,h` for one frame of a sheet) prints its rows, and those rows become the source you edit. Art that only git still holds comes out with `git show <rev>:<png> > out/pixel/old.png` first. Hand-made art, the owner's especially (`art/cabinet.ase`, and the Go player `src/ui/playerArt.ts` was imported from), is the quality bar. Keep its look and change only what the issue asks for. A reference sets the style: take its proportions, shading and poses from its pixels, and recolour or redraw only what makes the asset ours.

## Derive what follows

`scripts/pixel-art.ts` makes the pixels that follow from other pixels. Draw the part only a person can decide and **derive** the rest with its helpers (mirror, flip, outline, recolour, overlay, glint; the file's header lists them).

Give each sprite its own export, so a change is an `Edit` of a short block of rows. A rewrite of the whole art file costs more and risks the sprites you did not mean to change. Every export gets a `checkRows` call in its generator's test.

## Look at it

Check art as text first: `bun run pixel rows` and `checkRows` catch size, letters and stray colours without an image. Read a PNG only to judge the look, once per change; every image you read is paid for again on each later call. `bun run pixel` writes a small labelled sheet to `out/pixel/` and prints its path; pass `--scale` only when you need it bigger.

Run `bun run pixel` alone for its commands.

In the running game, the capture script shows the art (`docs/agents/visual-verification.md`). `pixel` is for the drawing loop before that.

## The bar

- **As good as before.** Art that replaces art is at least as good as what it replaces. Show the owner the `pixel before` sheet beside the capture screenshots, so the owner judges the change at a glance.
- **Specs name the starting art.** An issue that asks for art says which existing art to import and keep, and which choices the prototypes should offer. To bring a hand-made PNG under ADR 0006, the spec asks to import it with `pixel rows`, so its look stays the same.
