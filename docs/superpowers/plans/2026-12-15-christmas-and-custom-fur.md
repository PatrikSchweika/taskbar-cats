# Christmas, accessories and custom fur: implementation plan

> **For agentic workers:** use superpowers:executing-plans. Steps use checkboxes.

**Goal:** Per-cat custom coats and accessories, plus Christmas hats and snow, on both platforms.

**Architecture:** `core/coat.ts` owns colours, `core/looks.ts` turns settings into a `Look` and composes its SVG, `core/wardrobe.ts` builds and caches looks over platform I/O. `core/season.ts` and `core/snow.ts` add Christmas.

**Tech stack:** TypeScript, GJS/St, Electron renderer, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-15-christmas-and-custom-fur-design.md`

## Global constraints

The spec's Constraints section applies to every task. Tabs, `npm run fix`. Test first.

## Review focus

1. Hand-edited junk in `cat-coats` / `cat-accessories`, including markup: falls back, never reaches SVG (Task 1, 2).
2. A colour changed again while the previous look is still building: the last one wins, the dropped one is not kept (Task 3).
3. The extension is disabled mid-build: nothing stored, nothing logged (Task 3, 5).
4. The season ends while the shell keeps running: hats come off within a minute (Task 4).
5. All cats nap while it snows: the snow lands, then the drowsy rate returns (Task 4).

### Task 1: coats and settings

Create `src/core/coat.ts` (no imports, so `tools/` can load it without hooks); modify `config.ts`, the schema, `gen-sprites.ts` (palettes move to core).

Produces:
- `PATTERNS`, `type Pattern`, `interface Coat { pattern; fur; markings; eyes }`, `interface Palette`, `PALETTES`
- `isColour(text): boolean`, `parseCoat(text): Coat | null`, `formatCoat(coat): string` (`"stripes #e8913c #c26a1e #3f7a44"`)
- `coatOfPalette(name): Coat`, `coatPalette(coat): Palette`, `accessoryPalette(colour): Palette`
- settings `catCoats` (`cat-coats`), `catAccessories` (`cat-accessories`), `season` (`season`: auto | christmas | off), `snow`; table `CHOICE_SETTINGS`

- [ ] Tests: round trip; rejects wrong counts, short hex, unknown patterns, `"><script>`; every derived shade is a valid colour; belly lighter and outline darker than fur; schema agrees for the new keys.
- [ ] Implement, commit.

### Task 2: looks and accessory art

Create `src/core/looks.ts`; modify `sprites.ts` (manifest `accessories`), `gen-sprites.ts`, `tools/cli.ts` validate, asset tests.

Produces:
- `interface Look { key; palette; coat: Palette | null; layers: { name; colours: Palette | null }[] }`
- `resolveCatLook(settings, index, available, festive): Look`, `startingCoat(settings, index, available): Coat`
- `lookPaths(look, animation, frame): { base; layers }`, `composeFrame(look, base, layers): string`, `isStock(look)`
- `accessoryPath(name, animation, frame)`: `accessories/<name>/<animation>_<n>.svg`
- frames with `<g class="B" fill="#…">`; accessories `collar`, `bell`, `bow`, `santa-hat`

- [ ] Tests: stock look key equals the palette name; custom, accessory and hat keys; junk falls back; compose swaps by role even where two roles share a colour; accessory pixels stay on the grid.
- [ ] Implement, `npm run sprites`, render and look, commit.

### Task 3: wardrobe

Create `src/core/wardrobe.ts`; modify `types.ts` (`SpriteSource.wear(looks)`), `cat.ts` (`palette` becomes `look`), `colony.ts`.

Produces: `class Wardrobe<H>` with `wear(looks)`, `frames(key, animation)`, `destroy()`, over `LookIO<H> { read(path): Promise<string>; make(key, file, svg): Promise<H> }`.

- [ ] Tests: stock needs no I/O; `[]` while building, then the frames; a failure falls back to the stock palette and logs once; dropped or destroyed looks are not stored.
- [ ] Implement, commit.

### Task 4: season and snow

Create `src/core/season.ts` (`isChristmas(season, now)`) and `src/core/snow.ts` (`Snowfall`); modify `types.ts` (`FlakeView`), `colony.ts` (`createFlakeView(size)`, optional `now()` on the host).

- [ ] Tests: boundary dates; hats follow the date while running; snow off when switched off, out of season or asleep; `allAsleep` stays false until the last flake lands; flakes destroyed with the colony.
- [ ] Implement, commit.

### Task 5: GNOME

Create `lookFiles.ts` and `flakeView.ts`; modify `sprites.ts`, `catLayer.ts`, `extension.ts`, `preview.ts`, `prefs.ts`.

- [ ] Tests: composed frames land in the runtime directory; flakes are not reactive; settings changes apply live.
- [ ] Implement, check in a headless shell with its own data directory, commit.

### Task 6: Windows

Create `renderer/flakeView.ts`; modify `renderer/sprites.ts`, `preview.ts`, `overlay.*`, `settings.*`.

- [ ] Implement, drive both pages in headless Chrome, commit.

### Task 7: README and cleanup

- [ ] Document settings; run everything; remove this plan and the spec, as was done for earlier features.
