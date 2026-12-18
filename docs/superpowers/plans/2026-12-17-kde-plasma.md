# KDE Plasma Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The same cats, settings and arrange mode on a KDE Plasma 6 panel, installed from one file.

**Architecture:** A KWin script runs the shared `src/core/`, compiled for Qt's older JavaScript. Each tick, QML hands KWin's facts to an `App` class in TypeScript and gets back a `Scene`, which it draws. Every decision is in TypeScript and tested on plain Node. Every QML file only draws and passes clicks on.

**Tech Stack:** TypeScript, node:test, QML (Qt 6, `org.kde.kwin`, `QtCore`, `Qt.labs.platform`, Kirigami colours), Docker for the test desktop, Biome.

**Spec:** `docs/superpowers/specs/2026-12-17-kde-plasma-design.md`

## Global Constraints

- The script's id is `taskbar-cats` and never changes. The package is `Taskbar-Cats-<version>-kde-plasma.kwinscript`.
- GNOME and Windows behave, look and store settings exactly as before. Their tests change only where code they import has moved.
- KWin loads `contents/ui/main.qml` and no other name. QML imports only `kde.mjs` from our code, so that the polyfills always run first.
- QML has no `setTimeout`, `console.log` is not seen by users, and `src/core/` may use neither. Time and logging are passed in.
- Windows are made with `Component.createObject(null)`. Use `import QtQuick.Window as QW`, because `org.kde.kwin` has a `Window` of its own.
- Nothing may hold KWin for more than about 16 ms. A tick averages under 2 ms with eight cats.
- No new art. Do not change `version`.
- Start headless Plasma only with `tools/test-plasma.sh`, and stop it afterwards, also after a failure. Never touch other containers.
- Every task ends with `npm run check` and `npm run typecheck` passing. Node needs `export PATH="$(ls -d ~/.nvm/versions/node/*/bin | tail -1):$PATH"` in every shell call.
- Work on a branch `kde-plasma`. **Commit product code only once the user has said so.** Do not push.

## Review Focus

1. Windows on another virtual desktop keep their old `iconGeometry`, though the panel no longer shows their buttons (seen in a test on 6.8.4). Cats must not claw empty panel. (Task 4)
2. A panel that fits its content changes width with every app. That must not count as "panels changed" and move the cats to another screen. (Task 4)
3. The saved stretch of buttons comes from a wider screen than today's. The furniture must still stand on the floor. (Task 6)
4. Settings change while a slider is held, for instance because its own value was saved. The slider must not be rebuilt under the pointer. (Task 7)
5. All screens vanish for a moment, as with sleep or a docking station, perhaps while furniture is dragged. The cats wait and come back; nothing throws. (Tasks 5 and 9)

## File Structure

| File | Responsibility |
|---|---|
| `src/core/settingsText.ts` (new) | Labels, hints, headings and their order, with the platform's word for the bar |
| `src/core/rehoming.ts` (new) | Rehoming with eight seconds to undo it |
| `src/core/strip.ts` (moved from `win32/`) | How tall the drawing strip is |
| `src/core/colony.ts` | Optional last known buttons |
| `src/platform/kde/kde.ts` | The one module QML imports: polyfills, then `App` |
| `src/platform/kde/polyfills.ts` | The built-ins Qt lacks |
| `src/platform/kde/desktop.ts` | Which panel, which buttons, when to hide |
| `src/platform/kde/app.ts` | Runs the colony: facts in, scene out |
| `src/platform/kde/views.ts`, `sprites.ts`, `queue.ts` | Core views over QML items; frames as `data:` URLs; composing a little at a time |
| `src/platform/kde/guard.ts`, `store.ts` | Stop on errors and slowness; settings as one JSON text |
| `src/platform/kde/popup.ts`, `colour.ts` | What the settings popup shows and does; colour sums |
| `src/platform/kde/ui/*.qml` | `main`, `Strip`, `Handle`, `Toolbar`, `Tray`, `SettingsPopup`, `CatPage`, `ColourPicker` |
| `tools/kde.ts`, `tools/test-plasma.sh`, `tools/plasma/` | Build, pack, install; the test desktop |

Deciding on a panel (Task 4) comes before the first drawing (Task 5), so there is never a stand-in for it. Otherwise this follows the spec's order of work.

---

### Task 1: Shared settings text and rules

**Files:** Create `src/core/settingsText.ts`, `src/core/rehoming.ts`, `src/platform/win32/renderer/words.ts`. Move `src/platform/win32/strip.ts` to `src/core/strip.ts`, and its test to `tests/core/`. Delete `src/platform/win32/renderer/groups.ts`; its test becomes part of `tests/core/settingsText.test.ts`. Modify `win32/main.ts`, `win32/renderer/settings.ts`, `catList.ts`, `catPage.ts`. Test: `tests/core/settingsText.test.ts`, `tests/core/rehoming.test.ts`.

**Interfaces, produced:**

```ts
// settingsText.ts
const GROUPS = ["Behaviour", "Mischief", "Furniture and toys", "Technical"] as const;
type Group = (typeof GROUPS)[number];
function groupOf(setting: string): Group;                       // moved as it is
interface PlatformWords { bar: string; wiggleHint: string }     // bar: "taskbar" or "panel"
interface Label { title: string; hint?: string }
type TextKey = "season" | "arrange" | "hotkey" | "size";        // rows that are not plain settings
function labelOf(name: string, words: PlatformWords): Label;    // a setting or a TextKey; unknown: { title: name }
function positionsLabel(noun: "Bed" | "Post" | "Bowl"): Label;  // "Bed positions" and its hint
function seasonLabel(choice: SeasonChoice): string;             // "Automatic", "Off" or the season's title
const SEASONS_HINT: string;

// rehoming.ts
const UNDO_MS = 8000;
const FULL_HOUSE: string;                                       // moved from catList.ts
const LAST_CAT: string;                                         // moved from catPage.ts
type After = (ms: number, fn: () => void) => () => void;        // returns its cancel
class Rehoming {
	constructor(editor: CatEditor, after: After, changed: () => void);
	readonly message: string | null;                            // "Miso found a new home."
	rehome(id: string): boolean;
	undo(): void;
	drop(): void;                                               // take the message away, as adopting does
}
```

- [ ] **Step 1: Failing tests.**
  - Before moving anything, copy every title and hint the Windows window shows today into the test as literals. `labelOf(name, WINDOWS_WORDS)` returns exactly those for every key of `INT_SETTINGS` and `BOOL_SETTINGS` and for the four `TextKey`s. `WINDOWS_WORDS` is in `words.ts`, so that the test can import it without a DOM.
  - With `{ bar: "panel", wiggleHint: "w" }`, no title or hint contains "taskbar"; `labelOf("scratchIcons", …).title` is `"Claw at panel icons"`; `labelOf("wiggleIcons", …).hint` is `"w"`.
  - `labelOf("toString", …)` is `{ title: "toString" }`.
  - `Rehoming`, with a hand-driven `after`: after `rehome("a")` the message is `"<name> found a new home."`; `undo()` within 8000 ms brings the cat back to its old place and clears the message; once 8000 ms have passed the message is null and `undo()` changes nothing; a second `rehome` cancels the first timer and only the second cat can come back; `drop()` clears the message and cancels the timer; the last cat gives `false` and no message.
- [ ] **Step 2:** `node --import ./tests/support/hooks.ts --test tests/core/settingsText.test.ts tests/core/rehoming.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement,** and have Windows use it. `CatList` keeps its own notice element and draws `Rehoming.message` in it, passing an `after` made of `setTimeout` and `clearTimeout`. GNOME keeps its toast and its own wording.
- [ ] **Step 4:** Run both checks and `npm run win:build`. Expected: PASS. The Windows tests that stay are untouched; the two that moved changed only their import paths and, for the headings, their file.
- [ ] **Step 5:** Commit: `Share the settings text and the rehoming undo`.

---

### Task 2: The colony remembers the last buttons

**Files:** Modify `src/core/colony.ts`. Test: `tests/core/colony.test.ts`.

**Interfaces, produced:**

```ts
/** What a platform last knew of the buttons, for while there are none. */
interface LastButtons { size: number; span: Span | null }
class Colony { lastButtons: LastButtons | null }               // null at first; set by the platform
```

- [ ] **Step 1: Failing tests.**
  - `lastButtons` null: `sizeFor([])` is 40, as today.
  - `{ size: 46, span: null }`: `sizeFor([])` is 46. With icons of 32 it is 32. A size of 200 gives 96, and 5 gives 20.
  - Two beds, icons present, then `icons: []` with `lastButtons` holding the same size and span: no bed moves, and no cat changes size.
  - A fresh colony with `icons: []` and a span of 400 to 800 puts no bed between 400 and 800. When real icons then appear at 100 to 200, no bed moves.
  - `span: null`, then the first icons: the beds are laid out again, once.
  - Removing the icons with `lastButtons` null behaves as today.
- [ ] **Step 2:** `node --import ./tests/support/hooks.ts --test tests/core/colony.test.ts`. Expected: the new ones FAIL.
- [ ] **Step 3: Implement** in `sizeFor` and `_layout` only. The layout key's `icons.length > 0` becomes "a span is known".
- [ ] **Step 4:** Run both checks. Expected: PASS, with `tests/fixtures/easygoing.json` untouched.
- [ ] **Step 5:** Commit: `Let a platform remember the last dock buttons`.

---

### Task 3: Building the script

**Files:** Create `tools/kde.ts`, `tsconfig.kde.json`, `src/platform/kde/metadata.json`, `kde.ts`, `polyfills.ts`, `ui/main.qml` (an empty `Item` for now). Modify `package.json`, `tsconfig.json` (exclude `src/platform/kde/**`), `.gitignore` (`build-kde/`). Test: `tests/tools/kde.test.ts`, `tests/platform/kde/polyfills.test.ts`.

**Interfaces, produced in `tools/kde.ts`:**

```ts
function rewriteImports(js: string): string;          // relative "./x.js" → "./x.mjs", in from and import
function missingBuiltins(js: string): string[];       // what Qt lacks and polyfills.ts does not add
function assetsModule(root: string): string;          // exports `manifest` and `svgs: Record<path, text>`
function kdeMetadata(source: object, version: string): object;
function packageName(version: string): string;        // Taskbar-Cats-<version>-kde-plasma.kwinscript
```

and in `polyfills.ts`, which also calls it for the real globals when it loads:

```ts
function addMissing(to: { Object: ObjectConstructor; Array: ArrayConstructor }): void;
```

- Commands: `build [--debug] [--crowd] [--fault=throw|slow]`, `pack`, `install`, `clean`. Scripts `kde:build`, `kde:pack`, `kde:install`, `kde:clean`.
- `build` fills `build-kde/`: `metadata.json`, `contents/ui/*.qml`, `contents/ui/tray.png`, and the compiled tree as `.mjs` with `contents/ui/kde.mjs` at its top. It also writes `contents/ui/assets.mjs` and `contents/ui/build.mjs`, which exports `VERSION`, `DEBUG`, `CROWD` and `FAULT`. TypeScript sees those two through hand-written `.d.ts` files.
- `--debug` logs, every 60 ticks, the average tick and the longest time KWin was held, seen by a 5 ms timer. `--crowd` starts with eight cats and saves nothing. `--fault` makes every tick fail or take 60 ms. `pack` always builds with none of them.
- `tsconfig.kde.json` extends the root one: target `ES2016`, lib `["ES2022"]`, types `[]`, `src/core` and `src/platform/kde`. Add it to `npm run typecheck`.
- `metadata.json`: as the spec's approach needs, `"KPackageStructure": "KWin/Script"`, `"X-Plasma-API": "declarativescript"`, `"X-Plasma-MainScript": "ui/main.qml"`, `KPlugin` with `Id` `taskbar-cats`, `Name` `Taskbar Cats`, license MIT.
- `install` runs `kpackagetool6 -t KWin/Script -u build-kde`, or `-i` when it is not installed yet, and then says where to switch it on.

- [ ] **Step 1: Failing tests.**
  - `rewriteImports` changes `from "./a.js"`, `from "../core/a.js"` and `import "./a.js"`, and leaves `"a.js"` in other strings alone.
  - `missingBuiltins`: `[]` for `x.at(0)`, `x.flatMap(f)`, `Object.hasOwn(a, b)`. It names each of `Object.fromEntries`, `structuredClone`, `Object.groupBy`, `.findLast(`, `.replaceAll(`, `.toSorted(`, `.toReversed(`, `.with(` and `setTimeout(`. The same words in a comment do not count.
  - `assetsModule` holds every SVG under `src/assets/cats` and the manifest.
  - `kdeMetadata(…, "2.3.4")` has `KPlugin.Version` `"2.3.4"` and `KPlugin.Id` `"taskbar-cats"`.
  - `addMissing`, given the `Object` and `Array` of a fresh `node:vm` context with the three built-ins deleted: `[1,2].at(-1)` is 2, `[1,2].at(5)` is undefined, `[1,2].flatMap(n => [n, n])` is `[1,1,2,2]`, `Object.hasOwn({a:1}, "a")` is true and for `"toString"` false, and none of them is enumerable. Where the engine has them, they stay its own.
- [ ] **Step 2:** `node --import ./tests/support/hooks.ts --test tests/tools/kde.test.ts tests/platform/kde/polyfills.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** The build dies if `missingBuiltins` finds anything in any output file, or if `polyfills.mjs` is not the first import of `kde.mjs`.
- [ ] **Step 4:** Run both checks, then `npm run build && npm run win:build && npm run kde:pack`. Expected: PASS, `dist/` holds the package, and `build/` and `build-win32/` are as before. `unzip -Z1` lists `metadata.json` and `contents/ui/main.qml`.
- [ ] **Step 5:** Commit: `Build a KWin script from the shared core`.

---

### Task 4: Which panel, which buttons, when to hide

**Files:** Create `src/platform/kde/desktop.ts`. Test: `tests/platform/kde/desktop.test.ts`.

**Interfaces, produced.** All positions are KWin's own, across all screens.

```ts
interface ScreenFacts { name: string; rect: Rect }
interface WindowFacts {
	id: string; app: string; screen: string;
	dock: boolean; normal: boolean; hidden: boolean; minimized: boolean; fullScreen: boolean;
	here: boolean;                       // on the current desktop and activity
	frame: Rect; icon: Rect | null;
}
interface DesktopFacts {
	screens: ScreenFacts[];              // the primary one first
	windows: WindowFacts[];
	pointer: { x: number; y: number };
	mirrored: boolean;                   // a right-to-left desktop
}
interface Choice {
	screen: ScreenFacts;
	panel: WindowFacts | null;
	bar: Rect | null;                    // the panel, when it is along the bottom
	icons: IconRect[];                   // left to right; empty unless `bar`
}
class PanelPicker { pick(facts: DesktopFacts): Choice | null }   // null: no usable screen
function mustHide(choice: Choice, facts: DesktopFacts): boolean;
```

Rules the tests pin: a panel is along the bottom when it is wider than tall and nearer its screen's bottom than its top. A button counts when its window is `normal` and `here`, its `icon` is at least 4 px each way, and its centre is on the panel. Buttons at the same x and y are one. `logicalSize` is the rounded shorter side. A button wider than 1.5 times its height becomes the square at its left end, or at its right end when `mirrored`.

- [ ] **Step 1: Failing tests.**
  - Choosing: two bottom panels with one and three buttons gives the one with three. No buttons gives the one on the first screen, then any other bottom panel. Only a left panel on screen B gives B, `bar` null and no icons. No panel gives the first screen, `panel` null.
  - Provisional: with no buttons it picks A; the first button appears on B, so B; then A gets five buttons and it stays B. All buttons close and it stays B.
  - Choosing again: a panel is added or removed, a panel moves to another edge or screen, a screen comes, goes or changes size. **Not** again: a panel gets wider or narrower, or `hidden` changes.
  - A minimised window's button counts. Five windows with one `icon` position are one button. A window with `here: false` gives no button, though its `icon` is on the panel.
  - `icon` 54×46 stays whole, with `logicalSize` 46. `icon` 200×40 at x 100 becomes x 100, w 40; `mirrored`, x 260.
  - `mustHide`: true for a hidden chosen panel, and for a fullscreen, not minimised, `here` window on the choice's screen. False for one on another screen, on another desktop, or minimised, and for another hidden panel. A fullscreen window also hides the cats when there is no panel.
  - Nonsense: `screens: []` gives null. A screen or window with a NaN or infinite number, or a screen of zero size, is left out. Nothing throws.
- [ ] **Step 2:** `node --import ./tests/support/hooks.ts --test tests/platform/kde/desktop.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** "Panels or screens changed" compares each dock's id, screen and edge, and each screen's name and rect.
- [ ] **Step 4:** Run both checks. Expected: PASS.
- [ ] **Step 5:** Commit: `Choose a Plasma panel and read its buttons`.

---

### Task 5: Cats on the panel

**Files:** Create `queue.ts`, `sprites.ts`, `views.ts`, `guard.ts`, `app.ts` in `src/platform/kde/`, `ui/Strip.qml`, `tools/test-plasma.sh`, `tools/plasma/{Dockerfile,start.sh,shot.py,point.c}`. Modify `kde.ts`, `ui/main.qml`, `CLAUDE.md`. Test: `tests/platform/kde/{queue,guard,app,robust}.test.ts`, with a fake host in `tests/support/kde/harness.ts`.

**Interfaces, produced:**

```ts
class WorkQueue { add<T>(job: () => T): Promise<T>; run(jobs: number): boolean }   // false once empty
const JOBS_PER_FRAME = 4;

class TickGuard {
	constructor(log: (text: string) => void, now: () => number);        // milliseconds
	readonly stopped: boolean;
	run(tick: () => void): void;                                        // never throws
}

/** A QML item. Colours, sources and positions are set on it directly. */
interface Item { x: number; y: number; z: number; width: number; height: number;
	visible: boolean; opacity: number; destroy(): void; [property: string]: unknown }
interface Host {
	make(kind: "sprite" | "label" | "flake", layer: "snow" | "stage" | "tags"): Item;
	log(text: string): void;
	now(): number;                                                      // milliseconds
	after: After;                                                       // from core/rehoming
	saveSettings(text: string): void;                                   // used from Task 6
	saveButtons(text: string): void;                                    // used from Task 6
}
interface Scene { visible: boolean; interval: number; strip: Rect }     // Task 9 adds arranging
class App {
	constructor(host: Host, stored: { settings: string; buttons: string });
	readonly colony: Colony;
	hidden: boolean;                                                    // by the user
	tick(facts: DesktopFacts): Scene;
	compose(): boolean;                                                 // one frame's worth of dressing
	destroy(): void;
}
```

- The colony works in the strip's own space: x from the screen's left edge, `floorY` the strip's height. The strip is as wide as the screen, with `stripHeight(screen bottom − panel top, screen height)` from `src/core/strip.ts`; without a bottom panel that first number is 0.
- `interval`: `ACTIVE_INTERVAL_MS`, or `DROWSY_INTERVAL_MS` when all are asleep or nothing is shown. While not shown, the colony does not advance.
- Until Task 6, `App` uses the defaults and treats the panel's height as the last button size.
- `TickGuard` stops after 3 failed ticks in a row, or 10 in a row over 50 ms. It logs each error once, with its stack. When it has stopped, QML hides the strip and stops its timer.
- The sprites' `read` and `make` both go through `WorkQueue`. A QML timer at 16 ms calls `compose()` and stops itself when that returns false. `make` gives `data:image/svg+xml,` plus the encoded text.
- `Strip.qml`: flags `Qt.FramelessWindowHint | Qt.BypassWindowManagerHint | Qt.WindowTransparentForInput | Qt.WindowDoesNotAcceptFocus`, transparent, three layers. Sprites are an `Image` with `smooth: false` and a `Scale` for facing. A view sets `source` only when it changes, and keeps the old frame when given none.
- `main.qml` turns `Workspace` into `DesktopFacts`: `screenOrder`, `stackingOrder`, `cursorPos`, `currentDesktop`, `currentActivity`. An empty `desktops` or `activities` list means all of them. `Component.onDestruction` destroys the app and every window.

**The test desktop.** `tools/test-plasma.sh start [screens] [scale] | stop | install | point <x,y,s|down|up|click|right>... | key <code>... | shot <file> | log | run <command>...`

- Image `taskbar-cats-plasma` from `fedora:45` with these packages: kwin, kwin-wayland, plasma-workspace, plasma-desktop, kf6-kpackage, kf6-kconfig, kwrite, konsole, qt6-qtsvg, qt6-qtwayland, qt6-qtdeclarative-devel, mesa-dri-drivers, mesa-libgbm, mesa-libEGL, dbus-daemon, dbus-tools, python3-dbus, python3-pillow, plasma-wayland-protocols-devel, wayland-devel, gcc, procps-ng, libcap, google-noto-sans-fonts, breeze-icon-theme. It runs `setcap -r /usr/bin/kwin_wayland` and uses a user with uid 1000.
- Container `taskbar-cats-plasma`: `--network none --memory 4g --memory-swap 4g --pids-limit 1500 -e LANG=C.UTF-8`, plus one `/dev/dri/renderD*` and its group. `PLASMA_GPU` picks the device; otherwise take the first one that is not NVIDIA's.
- Inside: `dbus-run-session`, then `kwin_wayland --virtual --width 1280 --height 720 --output-count <screens> --socket wayland-0` with `KWIN_SCREENSHOT_NO_PERMISSION_CHECKS=1 KWIN_WAYLAND_NO_PERMISSION_CHECKS=1`, then `kactivitymanagerd` and `plasmashell`. Remove a stale `wayland-0*` first.
- `install` copies `build-kde/` in, runs `kpackagetool6`, sets `taskbar-catsEnabled` in `kwinrc`, and calls KWin's `reconfigure` up to 6 times, 3 s apart, until `isScriptLoaded` is true.
- `stop` removes only that container. `start` stops it first, and stops it again if Plasma does not come up.
- The trial's scripts are still in `/home/revel-patrik/.cache/claude-tmp/claude-1000/s/896236019734/scratchpad/kde-spike/` unless a reboot cleared them. They work; tidy them up rather than starting over.
- `CLAUDE.md` gains a section *Testing on KDE Plasma*: start headless Plasma only this way, always stop it afterwards, also after a failure, and extend the script rather than working around it.

- [ ] **Step 1: Failing tests.**
  - Queue: ten jobs and `run(4)` three times do 4, 4 and 2, in order; the last returns false. A job that throws rejects its own promise only. A job added by a promise's continuation runs in a later `run`.
  - Guard: two throws, a good tick, two throws: not stopped. Three throws: stopped, and `run` no longer calls its tick. Nine slow ones, a fast one, nine slow ones: not stopped. Ten of 51 ms: stopped. Ten of exactly 50 ms: not.
  - App on a 1280×720 screen with a 62 px panel: the strip is `{ x: 0, y: 720 - 238, w: 1280, h: 238 }`, and there are three cats. On a second screen at x 1280, the strip's x is 1280 and every cat is drawn between 0 and 1280.
  - `hidden`, a fullscreen window and a hidden panel each give `visible: false` and interval 250. Afterwards the cats are where they were, without a jump.
  - No screens for ten ticks and then one again: `visible` false and then true, with the same cats.
  - Until a look is composed no sprite has a source. After `compose()` has returned false, all of them do. Changing a cat's fur never sets a source to empty.
  - `destroy()` destroys every item the host made.
  - `robust.test.ts` starts a child Node process with a 30 s time limit, which runs 2000 ticks for each pair of settings (every number at its minimum, at its maximum, every key of the wrong type, `cats` with 50 entries) and desktop (a 1×1 screen, a 60 px wide one, a 30000×2000 one, a panel taller than its screen, no panel, NaN and infinite sizes). Expected: exit code 0.
- [ ] **Step 2:** Run those files. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** the TypeScript. Check every `while` and `for (;;)` in `src/core/` for a way not to end, and say in the commit message what was checked.
- [ ] **Step 4:** Run both checks. Expected: PASS.
- [ ] **Step 5: Write the QML and the test desktop.** Then `npm run kde:build -- --debug && tools/test-plasma.sh start && tools/test-plasma.sh install`, open `kwrite` and `konsole` with `run`, and take screenshots. Expected: three cats in front of the panel, one clawing a button; a click at a cat on a taskbar button reaches the button; a fullscreen window hides the cats.
- [ ] **Step 6: Measure,** with a `--debug --crowd` build. Expected: the tick average is under 2 ms, and KWin is never held for over 16 ms while cats are dressed; if it does, lower `JOBS_PER_FRAME`. No frame shows a blank cat.
- [ ] **Step 7: Break it,** once with `--fault=throw` and once with `--fault=slow`. Expected: the cats leave, one explanation is in the log, and windows still open and move.
- [ ] **Step 8:** Switch the script off in `kwinrc` and `reconfigure`. Expected: no strip in `Workspace.stackingOrder`, no more log lines. Then `tools/test-plasma.sh stop`.
- [ ] **Step 9:** Commit: `Draw the cats on a Plasma panel`.

---

### Task 6: Saved settings and the hide shortcut

**Files:** Create `src/platform/kde/store.ts`. Modify `app.ts`, `ui/main.qml`. Test: `tests/platform/kde/store.test.ts`, `app.test.ts`.

**Interfaces, produced:**

```ts
class SettingsStore {
	constructor(text: string, write: (text: string) => void, log: (text: string) => void);
	readonly settings: Settings;
	update(patch: Partial<Settings>): boolean;             // whether anything changed
	onChange(listener: (settings: Settings) => void): void;
}
class App { readonly store: SettingsStore }                // added
```

- Saved buttons are JSON: `{ "size", "min", "max", "screenWidth" }`, with `min` and `max` from the screen's left edge. They are written when they differ from what is stored and have been steady for 5 s. The span is used only on a screen of that width; the size always. Nothing readable gives the panel's height and a null span.
- QML: `Settings { location: StandardPaths.writableLocation(StandardPaths.ConfigLocation) + "/taskbar-cats.conf" }` from `QtCore`, with the properties `settings` and `buttons`, and `sync()` on destruction.
- `ShortcutHandler { name: "Taskbar Cats: hide"; text: "Taskbar Cats: hide or show"; sequence: "Ctrl+Alt+C" }` flips `app.hidden`.

- [ ] **Step 1: Failing tests.**
  - `""` gives the three starter cats and writes them at once, so that they stay who they are.
  - `"{oops"`, `"[]"`, `"5"` and `"null"` give the defaults and write nothing, until `update({ beds: 2 })`.
  - `update` with nothing new returns false and neither writes nor tells anyone. Out-of-range values come back clamped, as `normalizeSettings` does.
  - `toggle-hotkey` in the text is still there after an update. What is written reads back to equal settings, with a cat named `Žofie "😺" \ 1`.
  - App: buttons, then none: sizes and beds stay, and they also stay in a second `App` given the saved text. A span saved at width 3840 on a 1280 screen: every bed is between 0 and 1280.
  - Unreadable saved buttons count as none.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement.** Reuse `normalizeSettings`, `toStorage` and `readCats(…).converted`, as `win32/config.ts` does.
- [ ] **Step 4:** Run both checks. Expected: PASS.
- [ ] **Step 5: On the test desktop:** Ctrl+Alt+C hides and shows the cats. After killing and restarting the whole session, they have the same names, and the beds stand where they did before any app is open.
- [ ] **Step 6:** Commit: `Keep the cats' settings on Plasma`.

---

### Task 7: The tray icon and the settings popup

**Files:** Create `src/platform/kde/popup.ts`, `ui/Tray.qml`, `ui/SettingsPopup.qml`. Modify `app.ts`, `ui/main.qml`. Test: `tests/platform/kde/popup.test.ts`.

**Interfaces, produced:**

```ts
type Row =
	| { kind: "slider"; setting: string; label: Label; min: number; max: number }
	| { kind: "switch"; setting: string; label: Label; enabled: boolean }
	| { kind: "season"; label: Label; choices: { value: SeasonChoice; text: string }[] }
	| { kind: "position"; list: PositionList; index: number; label: Label }
	| { kind: "arrange" | "note" | "heading"; label: Label };
interface Section { title: string; rows: Row[] }
interface CatRow { id: string; name: string; about: string; look: string }
class PopupModel {
	constructor(app: App, host: Host);
	revision: number;                                  // goes up with every change QML must show
	readonly sections: Section[];                      // a new array only when rows come or go
	value(row: Row): number | boolean | string;        // a position: 0 to 100, or -1 for Auto
	set(row: Row, value: number | boolean | string): void;
	readonly cats: CatRow[];
	readonly canAdopt: boolean; readonly canRehome: boolean;
	readonly notice: string | null;
	adopt(): void; open(id: string): void; back(): void; rehome(id: string): void; undo(): void;
	readonly openCat: string | null;
	opened(): void; closed(): void;                    // the popup came up or went away
	frame(look: string, index: number): string;        // a preview's picture, or ""
}
class App { readonly popup: PopupModel }               // added
```

- `KDE_WORDS`: `{ bar: "panel", wiggleHint: "not available on KDE — a script cannot move the panel's icons" }`.
- The sections are *Seasons* and then `GROUPS`, with rows in the order of the Windows window. The hotkey row is a `note`, whose hint is `Ctrl+Alt+C unless you changed it, in System Settings > Keyboard > Shortcuts`.
- Rows never carry their value. QML binds to `value(row)` through `revision`, so a change while a slider is held does not rebuild it.
- A preview set of its own holds only the preview animation, as on Windows. `closed()` ends a name being typed, keeps the page that is open, and stops all composing for previews. The undo runs on `host.after`, so closing does not touch it.
- `SettingsPopup.qml`: flags `Qt.Popup`, 480×640 but never larger than the screen less 16 px a side, its bottom 8 px above the panel and its right edge 16 px from the screen's. The colours are Kirigami's theme colours. It closes with Escape, its button, or a click elsewhere. It is hidden rather than destroyed, which keeps the scroll position. The preview timer runs at `PREVIEW_FRAME_MS`, only while the popup is visible.
- `Tray.qml` is loaded by a `Loader` and uses `Qt.labs.platform`, with `visible: false` on its `Menu`, or the menu opens by itself. The menu is the one in the spec, with `Version <version>` disabled; *Arrange furniture* stays disabled until Task 9. A left click on the icon while the popup is open closes it.
- `ShortcutHandler { name: "Taskbar Cats: settings"; text: "Taskbar Cats: settings"; sequence: "" }`.

- [ ] **Step 1: Failing tests.**
  - The section titles are `["Seasons", "Behaviour", "Mischief", "Furniture and toys", "Technical"]`. Every key of `INT_SETTINGS` and `BOOL_SETTINGS` has exactly one row, except that a season's own switches show only in that season. No text contains "taskbar".
  - With beds 2 there are two bed positions, and with 0 neither they nor their heading. `set` on a position to 30 and back to -1 stores 30 and then `AUTO_POSITION`.
  - The `wiggleIcons` row is disabled, and `set` on it changes nothing.
  - Setting `fps` leaves `sections` the same array and raises `revision`. Setting `beds` gives a new array.
  - Rehome, `closed()`, 7 s, `opened()`: the notice is still there and `undo()` works. After 8 s it is gone, also while closed.
  - `open`, `closed`, `opened`: `openCat` is unchanged. If that cat is gone, it is null.
  - Between `closed()` and `opened()`, `compose()` dresses only the cats on the panel: a changed fur makes one look, and no picture for the popup.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement** the TypeScript, then the QML.
- [ ] **Step 4:** Run both checks. Expected: PASS.
- [ ] **Step 5: On the test desktop:** open it from the tray; adopt, rehome and undo; hold a slider while its cats change; scroll, close it by clicking elsewhere, and reopen it in the same place. Open it through `org.kde.kglobalaccel`'s `invokeShortcut`. Look at it in Breeze Light and Breeze Dark, and on a 1280×600 screen. With `Tray.qml` removed from the build, everything else still works.
- [ ] **Step 6:** Commit: `Add a tray icon and a settings popup on Plasma`.

---

### Task 8: A cat's own page

**Files:** Create `src/platform/kde/colour.ts`, `ui/CatPage.qml`, `ui/ColourPicker.qml`. Modify `popup.ts`, `ui/SettingsPopup.qml`. Test: `tests/platform/kde/colour.test.ts`, `popup.test.ts`.

**Interfaces, produced:**

```ts
interface Hsv { h: number; s: number; v: number }                  // each from 0 to 1
function toHsv(colour: string): Hsv;                               // "#rrggbb"
function toHex(hsv: Hsv): string;
interface CatPageValues {
	cat: CatRecord; look: string; line: string; coat: Coat;
	furs: { fur: string; label: string; look: string }[];
	accessory: string; accessoryColour: string;
	size: "small" | "normal" | "large" | "custom"; pixels: number;
	showCoat: boolean; showMarkings: boolean; showColour: boolean; canUndoRoll: boolean;
}
class PopupModel {                                                 // added
	readonly page: CatPageValues | null;
	readonly editor: CatEditor;
	pickFur(fur: string): void; setCoat(patch: Partial<Coat>): void;
	setAccessory(name: string, colour?: string): void;
	setSize(size: CatPageValues["size"] | number): void;
}
```

- The page has the rows, order and wording of `win32/renderer/catPage.ts`, with labels from `catText.ts` and the size hint from `labelOf("size", KDE_WORDS)`.
- `ColourPicker.qml` unfolds under its swatch: hue, saturation and brightness sliders and a `#rrggbb` field. It keeps its own `Hsv` while it is open, so that grey does not lose its hue. It hands a colour on when a slider is let go or the field is finished, never while sliding, because each colour passed over would be composed. Text that `isColour` refuses brings the old one back.

- [ ] **Step 1: Failing tests.**
  - `toHex(toHsv(c)) === c` for every colour in `PALETTES` and for `#000000`, `#ffffff`, `#808080` and `#ff0000`. `toHex({ h: 1, s: 1, v: 1 })` is `"#ff0000"`.
  - Picking *Custom* starts from the coat the cat wears. Another fur and *Custom* again bring that coat back. Markings show only with a pattern other than plain.
  - Choosing an accessory uses the colour last picked, or `DEFAULT_ACCESSORY_COLOUR`. `""` takes it off.
  - Size *Custom* starts at `customSize(cat.size)`.
  - Typing `""` and then `closed()` brings the old name back; typing `Tom` and then `closed()` keeps `Tom`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run both checks. Expected: PASS.
- [ ] **Step 5: On the test desktop:** type a name and click elsewhere; go through every control; pick a colour by slider and by text; *Surprise me* and *Undo*. Expected: everything shows on the cat at once and survives a restart, every drop-down opens inside the popup, and KWin is never held for over 16 ms while a page opens.
- [ ] **Step 6:** Commit: `Shape each cat from the Plasma popup`.

---

### Task 9: Arrange mode

**Files:** Create `ui/Handle.qml`, `ui/Toolbar.qml`. Modify `app.ts`, `popup.ts`, `ui/main.qml`, `ui/Strip.qml`, `ui/Tray.qml`. Test: `tests/platform/kde/arrange.test.ts`.

**Interfaces, produced:**

```ts
interface Arranging {
	hint: string;
	toolbar: { centreX: number; bottom: number };        // KWin's positions
	handle: Rect | null;                                 // over one piece of furniture
	outlines: { rect: Rect; pinned: boolean }[];         // in the strip's space
}
interface Scene { arranging: Arranging | null }          // added
class App {                                              // added
	readonly arranging: boolean;
	setArranging(on: boolean): void;                     // does nothing while the cats are not shown
	press(x: number, y: number): void;                   // KWin's positions
	release(): void;
	resetAll(): void;
}
```

- `handle` covers the furniture under the pointer, or the piece being held, wherever the pointer is. The drag follows `facts.pointer` each tick. While arranging, `interval` is 16.
- Both windows have the strip's flags without `WindowTransparentForInput`. The toolbar shows the hint, *Reset all* and *Done*. Its bottom is 8 px above the tallest piece, and its top never above the strip's.
- The settings' *Arrange on screen…* button closes the popup. The tray's tick and that button follow `app.arranging`.

- [ ] **Step 1: Failing tests.**
  - Pointer on a bed gives a handle over it; off the furniture, null. Press, move 200 px and release stores the percentage `percentAt` gives. The piece stays held when the pointer leaves it and the strip.
  - Two presses within 0.4 s on one piece store `AUTO_POSITION`. `resetAll` empties the three lists.
  - 120 s without a press ends it.
  - The user hides the cats, the panel hides, a fullscreen window opens, or all screens vanish, each in the middle of a drag: it ends, nothing is saved, and it does not come back by itself.
  - A count changed to 0 in the middle of a drag drops the piece without saving. The hint is then `ARRANGE_EMPTY_HINT`.
  - `setArranging(true)` while hidden leaves it off.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement** with `core/arrange.ts`'s `Arranger`.
- [ ] **Step 4:** Run both checks. Expected: PASS.
- [ ] **Step 5: On the test desktop,** also at 150% and with two screens: drag a bed past the edge and let go outside; double-click it; click a taskbar button beside it, which must work; *Reset all*; *Done*. Afterwards neither window is left.
- [ ] **Step 6:** Commit: `Arrange the furniture on Plasma`.

---

### Task 10: CI and releases

**Files:** Modify `.github/workflows/ci.yml`, `.github/workflows/release.yml`.

- [ ] **Step 1: CI.** In the `check` job, after *Build the Windows overlay*: `npm run kde:pack`, then a shape check like the extension's. `metadata.json`, `contents/ui/main.qml`, `contents/ui/kde.mjs` and `contents/ui/tray.png` must be in the package, the id must be `taskbar-cats`, the version must be `package.json`'s, and the extension's zip must still be in `dist/`.
- [ ] **Step 2: Release.** A job `kde` like `gnome`, without the GLib step: pack, the same shape check, upload as an artifact, attach to the release. `notes` needs `[windows, gnome, kde]` and gets, after the GNOME row: `row 'kde-plasma[.]kwinscript$' 'Linux, KDE Plasma 6' 'The KWin script. In System Settings open Window Management > KWin Scripts, choose *Install from File*, then tick Taskbar Cats.'`
- [ ] **Step 3: Check.** Run the two shape checks by hand on a fresh `kde:pack`, and once on a package without `tray.png`. Expected: pass, then fail naming the file. Both workflow files parse as YAML.
- [ ] **Step 4:** Run both checks, then commit: `Release the KDE package`.

---

### Task 11: The untested cases, a second Plasma, and the docs

**Files:** Create `docs/kde.md`, `tools/plasma/Dockerfile.kubuntu`. Modify `tools/test-plasma.sh` (`PLASMA_IMAGE=fedora|kubuntu`), `README.md`, `docs/settings.md`, `docs/development.md`, `docs/superpowers/specs/2026-12-17-kde-plasma-design.md`.

- [ ] **Step 1: Try every case** from the spec's "Not tested", with the packaged script, and write down what happens:
  - Installing in System Settings itself, on a fresh session: *Install from File*, tick, apply. Then log out and in.
  - The lock screen: no cats. (Already seen once with the trial version on 6.8.4.)
  - An auto-hidden panel sliding in and out. The container's made-up pointer did not trigger this before. If it still does not, ask the user to try it on a real desktop, and say in the docs only what was seen.
  - Panels on the left, the right and the top; two bottom panels on two screens; a floating panel; a panel with titles; changing virtual desktops.
- [ ] **Step 2: The Kubuntu LTS,** from `ubuntu:26.04`: repeat Task 5's steps 5 to 8 and one pass through Tasks 6 to 9. Fix what is small. If it cannot work, the docs name Plasma 6.8 as the minimum. Record both versions from the package manager, not from memory.
- [ ] **Step 3: Docs.**
  - `docs/kde.md`: supported versions; installing, updating and removing, by mouse and with `kpackagetool6`; the tray, the two shortcuts; what differs from the other platforms (no shaking, no pinned apps, cats over menus, one panel, only buttons of the current desktop); where the settings are.
  - The same file, *If the desktop freezes*: Ctrl+Alt+F3, log in, `kwriteconfig6 --file kwinrc --group Plugins --key taskbar-catsEnabled false`, then `loginctl terminate-user $USER`. Try it in the container as far as it can be, and say that the last command closes every program.
  - README: KDE in the opening line, an install section beside the other two, and how to open the settings. `docs/settings.md`: wherever it names the platforms. `docs/development.md`: the commands, the folder, the test desktop, the release asset.
  - The spec: its status, and the results under "Not tested".
- [ ] **Step 4: "Done when".** Go through the spec's list and write the evidence for each point in the hand-over. Compare the GNOME and Windows tests with `git diff main -- tests`: only import paths and the moved files differ.
- [ ] **Step 5:** `tools/test-plasma.sh stop`, and `docker ps -a` shows no `taskbar-cats-plasma`. Run both checks. Commit: `Document the cats on KDE Plasma`.
