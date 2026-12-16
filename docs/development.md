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
| `npm run sprites` | Regenerate the cat art |
| `npm run test:shell` | Run a hidden GNOME Shell for testing without touching your desktop |
| `npm run dev` | Run a nested GNOME Shell in a window. Needs GNOME 48 or older, because GNOME 49 removed `--nested` |

GNOME caches extension code, so after every change you need a full shell
restart. `npm run test:shell` and `npm run dev` avoid that.

## How it is built

- `src/core/` holds everything shared by both platforms: cat behaviour, the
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
- `tools/gen-sprites.ts` generates all the art as SVG. The output is committed,
  so installing needs no tools.
- Each tail has one set of fur frames, shared by every coat: a plain cat, with
  each pattern's markings in hidden groups. `src/core/looks.ts` picks the pattern,
  colours it, and adds any accessory while the cats run, once per look and not per
  frame. GNOME keeps the result in the session's runtime directory, which is
  emptied when you log out. Windows keeps it in memory.
- `tests/` mirrors `src/`. The tests run on plain Node with small stubs for the
  GNOME APIs, and they run on any OS.

## Releasing

Merging a new version to `main` releases it. Bump `version` in `package.json`
and `package-lock.json` together:

```bash
npm version <new version> --no-git-tag-version
```

Once CI passes on `main`, GitHub Actions tags the commit `v<version>` if that tag
does not exist yet. It then builds the Windows installers, the portable zips and
the GNOME extension zip, and attaches them all to the release. Installed Windows
apps download it on their own, so merge a version bump only when you mean to
publish.

If the automatic tag does not happen, push it by hand from the commit to release:

```bash
git tag v<version>
git push origin v<version>
```
