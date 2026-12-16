# Cat Temperaments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give each cat one of six temperaments that changes how it acts, and replace the shared Behaviour numbers with two switches.

**Architecture:** `src/core/temperament.ts` is a table of amounts plus one habit per temperament. `Cat` reads its own row instead of shared settings. Habits live in `src/core/habits.ts` and plug into two places in the cat's existing order of priorities. Both settings windows only show and store the choice.

**Tech Stack:** TypeScript, node:test, GJS with GTK4 and libadwaita, Electron, Biome.

**Spec:** `docs/superpowers/specs/2026-12-15-cat-temperaments-design.md`

## Global Constraints

- Easygoing is today's defaults and behaves exactly as today, using no extra random numbers. The only exception: a sleepy cat with a bed now reaches it.
- Amounts, intervals and distances start at the values in the spec. All but Easygoing's may be tuned, keeping their order. Every nap delay is above 0 and at most 60 s.
- The order of priorities is the spec's "What wins".
- Replaced GNOME keys stay in the schema, are never written, and are read only to convert.
- Conversions contain no randomness.
- GNOME Shell 45 to 50: only libadwaita 1.4 features.
- Distances are in cat sizes or logical pixels, scaled for HiDPI as today.
- Copy, exactly: the temperament names and lines in the spec, `Temperament`, `Cats follow the pointer`, `Each in its own way. Off means they ignore it.`
- No new art. Do not change `version`.
- Every task ends with `npm run check` and `npm run typecheck` passing. Node needs `export PATH="$(ls -d ~/.nvm/versions/node/*/bin | tail -1):$PATH"` in every shell call.
- **Commit product code only once the user has said so.** Do not push.

## Review Focus

1. A temperament is changed in the middle of its habit: the habit ends on the next tick, and a bed it held is free. (Task 3)
2. The bowl, bed or dock icons a habit is using disappear: nothing throws, and the cat carries on. (Tasks 3 and 4)
3. Other cats block a stalking hunter: it springs or gives up, and never creeps on the spot for ever. (Task 5)
4. Eight cats on a narrow floor: aloof cats settle, and zoomies stay within the floor. (Task 4)
5. The user turns *Cats follow the pointer* back on after it was converted to off: it stays on. (Task 2)

## File Structure

| File | Responsibility |
|---|---|
| `src/core/temperament.ts` (new) | The names, the table, reading a stored value |
| `src/core/habits.ts` (new) | The five habits: when each starts and ends, and where it sends the cat |
| `src/core/cats.ts`, `catEditor.ts`, `catText.ts` | The record field, starter cats, the random draw, the words |
| `src/core/cat.ts`, `colony.ts`, `social.ts`, `config.ts` | Read the table; run the habits; drop the shared numbers |
| `src/platform/gnome/cats.ts` | Conversion on GNOME |
| `src/platform/gnome/catPage.ts`, `win32/renderer/catPage.ts` | The drop-down |
| `tests/core/easygoing.test.ts`, `tests/fixtures/easygoing.json` (new) | Proof that Easygoing is unchanged |

---

### Task 1: A temperament on every cat's record

**Files:** Create `src/core/temperament.ts`. Modify `cats.ts`, `catEditor.ts`, `catText.ts` in `src/core`, `src/platform/gnome/cats.ts`, `tests/support/core/harness.ts`, `tests/support/gnome/stubs/Gio.ts`, the `cats` description in the schema. Test: `tests/core/temperament.test.ts` and the tests of the modified files.

**Interfaces, produced in `temperament.ts`:**

```ts
const TEMPERAMENTS = ["easygoing", "lazy", "playful", "hunter", "aloof", "glutton"] as const;
type Temperament = (typeof TEMPERAMENTS)[number];
type HabitKind = "nap" | "zoomies" | "stalk" | "distance" | "food";
interface Traits {
	topSpeed: number; pace: number; interest: number; noticeRadius: number;
	napAfter: number; hungerAfter: number; playfulness: number; playRest: number;
	habit: HabitKind | null;
}
const TRAITS: Readonly<Record<Temperament, Traits>>;      // the spec's table; aloof's noticeRadius is 0
const CHARACTERS: readonly Temperament[];                 // those with a habit, in order
function readTemperament(raw: unknown): Temperament;      // anything unknown is "easygoing"
```

- `CatRecord.temperament: Temperament`. `normalizeCats` reads it with `readTemperament`.
- `convertLegacyCats(src)`: when `src` has no key besides `cats` and `follow-pointer`, the three cats are playful, lazy, hunter. Otherwise all are easygoing.
- `loadCats` on GNOME puts only keys the user has set into `src`: for each of `settings.settings_schema.list_keys()` except `ARRANGE_KEY`, `settings.get_user_value(key)?.deepUnpack()`. The stub gets both, treating every entry in `values` as set by the user.
- `catText.ts`: `TEMPERAMENT_LABELS` and `TEMPERAMENT_LINES`, both `Readonly<Record<Temperament, string>>`.
- `makeCats` in the harness gives `temperament: "easygoing"`. `makeSettings` uses default cats made easygoing.

- [ ] **Step 1: Failing tests.**
  - Table: every `napAfter` is in (0, 60]; only easygoing has no habit, and the other five habits differ; easygoing equals `{ topSpeed: 160, pace: 0.55, interest: 60, noticeRadius: 260, napAfter: 20, hungerAfter: 1800, playfulness: 1, playRest: 8, habit: null }`.
  - `readTemperament`: `"lazy"` stays; `undefined`, `5`, `"toString"`, `"Lazy"` give `"easygoing"`.
  - Conversion: `{}` and `{ cats: [] }` give `["playful", "lazy", "hunter"]` with furs black, calico, grey-tabby. `{ "cat-count": 3 }`, `{ "bed-count": 0 }` and `{ "max-speed": 90 }` give three easygoing cats. A stored cat without the field is easygoing.
  - GNOME `loadCats`: a store where nothing is set gives the starters, twice in a row; one with only `bed-count` set gives easygoing cats.
  - Windows `ConfigStore`: no file gives the starters; a file holding `{}` too; a file from 1.10 with all defaults written gives easygoing.
  - Adopting, over 200 seeds: never easygoing; the first five adopted beside an easygoing cat are all different.
  - Surprise: on a fresh cat the temperament changes to another one, and `undoRoll` brings it back; after `update(id, { temperament: "aloof" })` on a fresh cat it stays aloof; on a cat whose page was left it never changes.
  - `describeCat`: `"Lazy calico, fluffy tail, bell"`, `"Easygoing grey tabby"`, `"Lazy, own colours, bow tie"`.
  - Every temperament has a label and a line.
- [ ] **Step 2:** `node --import ./tests/support/hooks.ts --test tests/core/temperament.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** The editor keeps `temperamentPicked` beside `nameTyped` for the fresh cat, set by `update` when the patch has a temperament. Fix existing tests that compare whole records or descriptions.
- [ ] **Step 4:** Run both checks. Expected: PASS.
- [ ] **Step 5:** Commit: `Give every cat a temperament`.

---

### Task 2: Cats act on their own numbers

**Files:** Create `tests/core/easygoing.test.ts`, `tests/fixtures/easygoing.json`. Modify `cat.ts`, `colony.ts`, `social.ts`, `config.ts` in `src/core`, `src/platform/gnome/cats.ts`, `extension.ts`, `prefs.ts`, `src/platform/win32/renderer/settings.ts`, `groups.ts`, the schema, the harness, and tests that set the old numbers.

**Interfaces:**
- `CatConfig` becomes `{ followPointer: boolean; scratchIcons: boolean; fps: number }`. `Settings` and `INT_SETTINGS` lose `maxSpeed`, `attraction`, `attractRadius`, `sleepAfter`, `hungerAfter`, `playFrequency`. `BOOL_SETTINGS` starts with `followPointer: { key: "follow-pointer", default: true }`.
- `config.ts`: `REPLACED_KEYS`, the six old key names, for the schema test; `convertFollowPointer(src: Record<string, unknown>): boolean`, false only when `mouse-attraction` is a number of 5 or less.
- `Cat`: `temperament: Temperament` (get and set; a constructor option defaulting to `"easygoing"`), and `traits: Traits`, set with it and writable for tests. `Colony.sync` sets it from the record.
- `Cat.soundAsleep: boolean`: in `SLEEP` because the pointer has been still for the cat's own `napAfter`.
- `social.ts`: `PLAY_RATE = 0.2`; `playRate` and the `rate` argument of `Playground.update` go away.
- `mouse.ts`: `MOUSE_TOP_SPEED = 160` replaces `topSpeed` in its context.
- `gnome/cats.ts`: `loadFollowPointer(settings): void` writes `false` once if `follow-pointer` has no user value and the conversion says so. The extension and `prefs.ts` call it before reading.

- [ ] **Step 1: Record today's behaviour before changing anything.** `easygoing.test.ts` runs a colony of three easygoing cats for 300 s at 1/30 s with a seeded `Math.random` (mulberry32, seed 1), six icons, and a scripted pointer: 60 s crossing the dock at 100 px up, 40 s parked there, 60 s moving 600 px up, then parked. Two scenes: bare, with the mouse every 120 s; and with one bed, post and bowl, hunger starting at 0.95, and the pointer always 600 px up. It compares `x` (2 decimals) and `state` of each cat every 5 s, plus a SHA-256 over every tick, with the fixture. `UPDATE_FIXTURES=1` writes it. Generate it on the code as it is now, then run it again. Expected: PASS.
- [ ] **Step 2: Failing tests.**
  - Two cats side by side, lazy and hunter, chasing one mouse: the hunter's fastest tick is above 200 px/s, the lazy one's at most 110, both also at `scale = 2` when doubled.
  - Pointer 400 px up: only the hunter heads for it. Pointer 100 px up: the aloof cat never does.
  - Each temperament alone, with the pointer still from the start, is `soundAsleep` between its `napAfter` and `napAfter + 15` s.
  - A pointer parked on a cat stops counting as hovering after that cat's own `napAfter`.
  - `allAsleep` is true only when every cat is `soundAsleep`.
  - A lazy cat wandering alone shows `walk` and never `run`.
  - Over 2000 simulated seconds with bowls, a glutton eats about twice as often as an easygoing cat.
  - Playground, over 500 started games among one playful and two easygoing cats: the playful one leads 55 to 65 percent. An aloof cat is in none. Two aloof cats alone never play. Two lazy cats start about 0.3 times as many as two easygoing ones. A playful cat is ready again after 4 s.
  - `followPointer: false`: no temperament heads for the pointer, all still hold still when hovered and still hunt the mouse.
  - Conversion: attraction 0 and 5 give off; 6, 60, missing and `"0"` give on; a stored `follow-pointer` always wins. On GNOME it is written once, and after the user sets it to true, loading again leaves it true.
  - Schema: the six `REPLACED_KEYS` are all present.
  - `groupOf("followPointer")` is Behaviour; the removed names are in no group.
- [ ] **Step 3: Implement.** Keep the single start roll first in `Playground.update`, whether or not anyone is ready, so random numbers are used in today's order. Multiply the rate by the mean playfulness of the ready cats, leave out cats at 0, and pick the starter by cumulative weight. With equal weights that gives today's pick. Tests that set the old numbers on `cfg` set them on `cat.traits` instead, through a harness helper `makeTraits(over)` that keeps the old `DEFAULT_CFG` values.
- [ ] **Step 4: Settings windows.** GNOME Behaviour: `Cats follow the pointer`, `Cats play together`, `Show names on hover`, the shortcut; remove the five rows and *Hungry after*; group description "What the cats do, whatever their temperament." Windows: the same order, label and hint; remove the six labels and places.
- [ ] **Step 5:** Run both checks. Expected: PASS, the fixture untouched.
- [ ] **Step 6:** Commit: `Let each cat act on its own temperament`.

---

### Task 3: Beds that work, and the lazy cat's naps

**Files:** Create `src/core/habits.ts`, `tests/core/habits.test.ts`. Modify `cat.ts`, `colony.ts`.

**Interfaces, produced in `habits.ts`:**

```ts
/** What a habit may look at. Positions are in the drawing space. */
interface HabitScene {
	x: number; size: number; minX: number; maxX: number;
	icons: readonly IconRect[]; bowls: readonly Prop[];
	neighbours: readonly Cat[]; self: Cat;
	pointer: { x: number; y: number; idleTime: number };
}
/** What it wants. `speed` is a share of top speed. */
interface HabitMove {
	target: number; speed: number;
	/** Shown once the cat stands still. */
	pose?: CatState; face?: number;
	/** Asleep, in a bed if there is one. */
	nap?: boolean;
	/** Springing: pounce, and travel to `target` while doing it. */
	leap?: boolean;
}
interface Habit {
	readonly kind: HabitKind;
	/** @param clear nothing that outranks this habit applies. */
	step(dt: number, scene: HabitScene, clear: boolean): HabitMove | null;
	/** Somewhere it would rather wander to, or null. */
	wander?(scene: HabitScene): number | null;
}
function makeHabit(kind: HabitKind | null): Habit | null;
```

- `Cat` makes its habit when its temperament is set, steps it once per tick, and drops it when the temperament changes. `clear` depends on the kind: `nap` ranks below food, `stalk` takes the place of following the pointer, the rest rank below a game.
- `Cat.napping: boolean`: asleep or on its way because of the nap habit.

- [ ] **Step 1: Failing tests.**
  - For each temperament: a bed out, pointer parked 100 px up and near: asleep in the bed within `napAfter + 20` s. Without the bed rule this fails today.
  - Lazy, pointer moving 600 px up for 30 minutes: 6 to 14 naps, each 45 to 90 s, none for any other temperament.
  - With a free bed it naps there; without one, where it stands.
  - A pointer passing 100 px up does not wake it. A mouse, hovering, `pet()` and hunger each do, and free the bed.
  - It is not picked for a game while napping, and does not start a nap during one.
  - One lazy cat napping with snow on: `allAsleep` is false and snow keeps falling. If the pointer then stays still it becomes `soundAsleep` without getting up.
  - Changing it to playful mid-nap wakes it on the next tick and frees the bed. Removing the bed mid-nap does not throw.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement.** Work out `sleepy` and claim the bed before `interested`. A sleepy cat that has a bed is not interested in the pointer. Timers start at a random point of their range. Easygoing has no habit object, so it draws nothing.
- [ ] **Step 4:** Run both checks. Expected: PASS, the fixture untouched.
- [ ] **Step 5:** Commit: `Let lazy cats nap while you work`.

---

### Task 4: Zoomies, space and food

**Files:** Modify `habits.ts`, `cat.ts`. Test: `tests/core/habits.test.ts`.

**Interfaces:** Consumes Task 3's. Adds the kinds `zoomies`, `distance`, `food`.

- [ ] **Step 1: Failing tests**, each with the pointer away and moving:
  - Playful alone for 30 minutes: 10 to 20 dashes at full speed towards the further end, each at most 10 s, never outside the floor. Happens with `social` off.
  - Playful during a game, a hunt or while following the pointer: no dash starts, and a dash under way stops.
  - Aloof with an easygoing cat held sitting 1 size away: after 2 to 3 s it leaves and ends at least 4 sizes from everyone. A cat only walking past does not move it.
  - Aloof among eight cats on a 500 px floor for 5 minutes: moves at most once every 10 s, and always stays on the floor.
  - Aloof while `soundAsleep` beside another cat: stays.
  - Glutton with a bowl, not hungry, for 30 minutes: 35 to 65 percent of its wanders end beside the bowl, sitting 10 to 30 s. `bowl.eater` stays null, and another cat can eat meanwhile.
  - Glutton without bowls for 30 minutes: 7 to 16 times it sits up (`alert`) for 5 s within a cat's size of an outer icon edge. Without icons, where it stands. Its hunger does not rise.
  - Bowl removed while it sits there, icons gone while it begs: nothing throws, and it wanders again.
  - None of the three ever happens for another temperament.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement** with the spec's values. `wander` is asked only when a habit exists, before the usual target is drawn.
- [ ] **Step 4:** Run both checks. Expected: PASS, the fixture untouched.
- [ ] **Step 5:** Commit: `Give playful, aloof and glutton cats their habits`.

---

### Task 5: The hunter's stalk

**Files:** Modify `habits.ts`, `cat.ts`. Test: `tests/core/habits.test.ts`.

**Interfaces:** Adds the kind `stalk`. Uses `HabitMove.leap`. Distances are horizontal, from the cat to the pointer.

Phases: **run** (full speed) until 6 sizes away → **creep** (walking pace) until 1.5 → **watch** (`alert`, 0.5 to 1 s) → **leap** (`pounce` for `POUNCE_SECONDS`, landing 0.3 sizes short of the pointer) → **rest** 5 to 10 s, following as other cats do. A hunter heads straight for the pointer, without the fanning out used for groups.

- [ ] **Step 1: Failing tests.**
  - Pointer 1000 px away and 100 px up, jittering: states appear in the order `run`, `walk`, `alert`, `pounce`; the creep starts at about 6 sizes and the leap at about 1.5; during the pounce it travels more than 0.8 sizes.
  - The same with the pointer 10 px up, over the icons. It still pounces, and only then holds still under the pointer.
  - No stalk starts when the pointer is within 3 sizes, or has not moved since the last pounce, for 60 s.
  - The pointer moves 10 sizes away during the creep: it runs again.
  - Three easygoing cats sitting in the way for 60 s: at least one pounce, or the stalk is given up. No creep lasts longer than 10 s.
  - A mouse, petting or hunger ends a stalk. `followPointer: false`: none ever starts. Once `napAfter` has passed, none starts and the hunter sleeps.
  - Another temperament never pounces without a mouse. Catching a mouse still pounces on the spot.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement.** A leap is the one time a pouncing cat moves. A creep of 8 s without reaching 1.5 sizes leaps if it is within 3, and otherwise rests.
- [ ] **Step 4:** Run both checks. Expected: PASS, the fixture untouched.
- [ ] **Step 5:** Commit: `Let hunters stalk the pointer`.

---

### Task 6: Picking a temperament

**Files:** Modify `src/platform/gnome/catPage.ts`, `src/platform/win32/renderer/catPage.ts`, `settings.html` if it needs styling.

**Interfaces:** Consumes `TEMPERAMENTS`, `TEMPERAMENT_LABELS`, `TEMPERAMENT_LINES`, `editor.update(id, { temperament })`.

- [ ] **Step 1: GNOME.** An `Adw.ComboRow` titled `Temperament` under *Name*, made with `_choice`, whose subtitle is the picked one's line. `_show` sets both.
- [ ] **Step 2: Windows.** A `dropDown` in a `row` under the name, the line as its hint. `refresh` sets both. The select is named for screen readers as the others are.
- [ ] **Step 3:** Run both checks. Expected: PASS. The list needs no change, since it shows `describeCat`.
- [ ] **Step 4: Look at the Windows page** in the built-in browser with a stand-in for Electron's main process. Expected: the line follows the choice, *Surprise me* and *Undo* move it on a fresh cat, and the list updates.
- [ ] **Step 5:** Commit: `Pick a cat's temperament on its page`.

---

### Task 7: Documentation, and watching the cats

**Files:** Modify `docs/settings.md`, `README.md`, `docs/development.md` if it describes behaviour files.

- [ ] **Step 1:** `docs/settings.md`: *Temperament* in the cat page list, with a table of the six and what each does; what *Adopt* and *Surprise me* do with it; the new switch; remove the six old rows. Say that cats from before are Easygoing and that the old numbers are gone.
- [ ] **Step 2:** README: a short section on temperaments in its own tone, after "What they get up to".
- [ ] **Step 3: Ask the user, then watch.** Installing puts this build over their own copy of the extension. With `TMPDIR` and `XDG_DATA_HOME` set for this run, start `tools/test-shell.sh` with one cat of each temperament and take shots of each habit and of both settings pages. Tune amounts if two temperaments look alike. Then `tools/test-shell.sh stop`, and check that `pgrep -a ibus-daemon` lists only the desktop's own.
- [ ] **Step 4:** Run both checks one last time. Expected: PASS.
- [ ] **Step 5:** Commit: `Describe the temperaments`.
