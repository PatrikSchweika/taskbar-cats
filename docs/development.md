# Development

## Build from source

You need Node 22.22.2 or newer. Everything in the project is TypeScript,
including the build tools and the sprite generator.

```bash
git clone https://github.com/PatrikSchweika/taskbar-cats.git
cd taskbar-cats
npm install
```

| Command | What it does |
|---|---|
| `npm run check` | Lint, type-check, validate, and run all tests |
| `npm test` | Run the unit tests |
| `npm run ext:install` | Build and install the GNOME extension for the current user |
| `npm run ext:enable` / `ext:disable` / `ext:prefs` | Turn the extension on or off, or open its settings |
| `npm run ext:pack` | Build the extension zip into `dist/` |
| `npm run win:dev` | Windows only. Build and run the Windows app |
| `npm run win:pack` | Windows only. Build the installer and a portable zip into `dist/win32/` |
| `npm run kde:build` | Build the KDE script into `build-kde/` |
| `npm run kde:install` | KDE only. Build and install the script for the current user. It says what to do next |
| `npm run kde:pack` | Build the `.kwinscript` file into `dist/` |
| `npm run sprites` | Regenerate the cat art |
| `npm run test:shell` | Run a hidden GNOME Shell for testing without touching your desktop |
| `tools/test-plasma.sh` | Run a hidden KDE Plasma for testing (see below) |
| `npm run dev` | Run a nested GNOME Shell in a window. Needs GNOME 48 or older, because GNOME 49 removed `--nested` |

GNOME caches extension code, so after every change you need a full shell
restart. `npm run test:shell` and `npm run dev` avoid that.

### A KDE Plasma to test in

`tools/test-plasma.sh` runs Plasma in a Docker container, without a screen,
network or access to your own desktop. It needs Docker and a graphics device, and
builds its image the first time.

```bash
npm run kde:build
tools/test-plasma.sh start
tools/test-plasma.sh install
tools/test-plasma.sh run -d konsole
tools/test-plasma.sh shot plasma.png
tools/test-plasma.sh stop
```

The top of the script lists everything else it can do, such as clicking, typing
and more screens. Set `PLASMA_IMAGE=kubuntu` for the Plasma in the current Kubuntu
LTS instead of the newest one. Try both before a release, because CI has no
graphics device and cannot run Plasma. Always `stop` it, which removes both.

KWin keeps the code it has loaded, so `start` again before you install a new build.
`npm run kde:build -- --debug` logs how long the cats hold KWin up. While the
settings are open or scroll, it says too much: use `tools/test-plasma.sh held 5`,
which asks KWin from outside for five seconds.

## How it is built

- `src/core/` holds everything shared by all platforms: cat behaviour, the
  colony, the furniture, the mouse, outfits, seasons, and the settings.
- Each cat is one record with an `id` (`src/core/cats.ts`), and the colony
  matches the cats on screen to the records by it. What the settings can do to a
  cat, such as adopting, rehoming and undoing, is in `src/core/catEditor.ts`. The
  settings windows only draw it, so add new rules there.
- A cat's temperament is a row of numbers in `src/core/temperament.ts`, plus one
  habit from `src/core/habits.ts`. A habit only says where the cat would go and
  what it would do there. `src/core/cat.ts` decides whether anything more
  important is going on. Easygoing cats have no habit and must keep moving exactly
  as they do now: `tests/core/easygoing.test.ts` compares them with a recording.
- `src/platform/gnome/` finds the dock and draws the cats inside GNOME Shell.
- `src/platform/win32/` finds the taskbar buttons and draws the cats in an
  Electron overlay on Windows.
- `src/platform/kde/` finds the panel and draws the cats inside KWin, the window
  manager of KDE Plasma. TypeScript decides everything, and the QML in `ui/` only
  draws. Qt runs older JavaScript than Node and has bugs of its own, so
  `tools/kde.ts` fails the build on what it cannot run. That goes for `src/core/`
  too: no generators, no async functions, and no function that takes two of its
  parameters apart.
- `tools/gen-sprites.ts` generates all the art as SVG. The output is committed,
  so installing needs no tools.
- Each tail has one set of fur frames, shared by every coat: a plain cat, with
  each pattern's markings in hidden groups. `src/core/looks.ts` picks the pattern,
  colours it, and adds any accessory while the cats run, once per look and not per
  frame. GNOME keeps the result in the session's runtime directory, which is
  emptied when you log out. Windows and KDE keep it in memory.
- `tests/` mirrors `src/`. The tests run on plain Node with small stubs for the
  GNOME APIs, and they run on any OS.

## Releasing

Merging a new version to `main` releases it. Bump `version` in `package.json`
and `package-lock.json` together:

```bash
npm version <new version> --no-git-tag-version
```

Once CI passes on `main`, GitHub Actions tags the commit `v<version>` if that
tag does not exist yet. It then builds the Windows installers, the portable
zips, the GNOME extension zip and the KDE `.kwinscript` file, and attaches them
all to the release. Installed Windows apps download it on their own, so merge a
version bump only when you mean to publish.

If the automatic tag does not happen, push it by hand from the commit to release:

```bash
git tag v<version>
git push origin v<version>
```
