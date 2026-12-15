# Taskbar Cats

Small pixel-art cats that live on your dock or taskbar. They chase your mouse
pointer, sit and look up at it, nap when you ignore them, and scratch your app
icons. When they have nothing better to do, two cats sometimes play together:
they chase each other, play-fight or groom. You can give them beds, scratching
posts and food bowls; with bowls out, the cats get hungry every so often and
eat from them. Hover over a cat and it shows its name on a small tag. Rub the
pointer back and forth over a cat and it purrs. Now and then a mouse runs
across the screen and every cat goes after it.

Each cat can have fur in your own colours, and wear a collar, a bell or a bow
tie. At Christmas the cats put on Santa hats and it snows along the dock. At New
Year they wear party hats under falling confetti.

It runs on two platforms:

- **Ubuntu / GNOME** (GNOME Shell 45 to 50) as a shell extension. On GNOME the
  scratched icon really shakes.
- **Windows** as a small app that draws the cats over the taskbar. The icons
  cannot shake there, because the taskbar belongs to Windows. See
  [docs/windows.md](docs/windows.md).

![six fur colours across seven animations](docs/sprites.png)

## Install

### Windows

Download `Taskbar-Cats-<version>-windows-x64-setup.exe` from the
[releases page](https://github.com/PatrikSchweika/taskbar-cats/releases) and
run it. No admin rights are needed. The app updates itself. Windows will warn
you that the file is not signed. Click **More info**, then **Run anyway**.

Right-click the cat icon in the notification area for settings and to quit.

### Ubuntu / GNOME

Download `Taskbar-Cats-<version>-gnome-shell-extension.zip` from the
[releases page](https://github.com/PatrikSchweika/taskbar-cats/releases), then:

```bash
gnome-extensions install --force Taskbar-Cats-*-gnome-shell-extension.zip
```

Now restart GNOME Shell. On X11 press <kbd>Alt</kbd>+<kbd>F2</kbd>, type `r`,
press <kbd>Enter</kbd>. On Wayland log out and back in. Then enable it:

```bash
gnome-extensions enable taskbar-cats@patrikschweika.github.io
```

To open the settings:

```bash
gnome-extensions prefs taskbar-cats@patrikschweika.github.io
```

The extension does not update itself. To update, install the new zip the same
way and restart the shell again.

If GNOME says the extension "does not exist", the shell has not seen it yet.
Restart the shell first, then enable it.

## Settings

All settings apply at once. No restart is needed.

| Setting | Default | What it does |
|---|---|---|
| Cats | 3 | How many cats (1 to 8) |
| Each cat: name | Cat N | Shown in the settings and on the cat's name tag |
| Each cat: fur palette | Auto | This cat's fur colour. Auto takes its turn through every palette. Custom lets you pick the pattern and colours |
| Each cat: accessory | None | A collar, a collar with a bell, or a bow tie, in any colour |
| Each cat: size | Auto | This cat's size in pixels (16 to 128). Auto matches the dock icons |
| Mouse attraction | 60 | How strongly cats chase the pointer. 0 turns it off |
| Attraction radius | 260 | How far from the bottom of the screen the pointer still matters |
| Top speed | 160 | Pixels per second when running |
| Nap after | 20 | Seconds without movement before a cat sleeps. 0 keeps them awake |
| Cats play together | on | Idle cats sometimes chase, play-fight or groom each other |
| Play frequency | 5 | How often idle cats start a game, from 1 (rarely) to 10 (all the time) |
| Show names on hover | on | Hold the pointer over a cat to see its name |
| Hide or show the cats | Ctrl+Alt+C | A keyboard shortcut that hides every cat and brings them back. Works in any program. Clear it to turn it off |
| Scratch app icons | on | Cats stop at an icon and claw it |
| Shake the scratched icon | on | GNOME only. Moves the real dock icon |
| Cat beds | 0 | Beds next to the dock (0 to 8). Sleepy cats walk to a free bed |
| Scratching posts | 0 | Posts next to the dock (0 to 8). Cats claw these instead of icons |
| Food bowls | 0 | Bowls next to the dock (0 to 8). Hungry cats eat from them. Rub the pointer over an empty bowl to fill it |
| Hungry after | 1800 | Seconds after a meal before a cat is hungry again |
| Bed / post / bowl positions | Auto | Where each bed, post or bowl stands, as a percent of the screen width |
| Mouse visits | 120 | Seconds between mice. 0 means no mice |
| Season | Automatic | The season the cats dress up for. Automatic follows the calendar. Pick a season to keep it on all year, or turn it off |
| Christmas: Santa hats | on | Every cat wears a Santa hat |
| Christmas: snow | on | Snow falls along the bottom of the screen, no higher than the dock or taskbar. It stops while the cats sleep. With a dock on the side of the screen it falls on the dock alone. On Windows it needs the taskbar at the bottom of the screen |
| New Year: party hats | on | Every cat wears a party hat |
| New Year: confetti | on | Coloured confetti falls where the snow does, under the same rules |
| Animation frame rate | 12 | Sprite frames per second |

The settings show a small animated preview of what each cat will wear.

### Your own fur colours

Set a cat's fur palette to *Custom*. It starts from the coat the cat is wearing,
so you can change one thing and leave the rest. Choose a pattern (plain,
stripes, points like a siamese, or patches like a calico), then a colour for the
fur, the markings and the eyes. The belly and the outline are shades of the fur
colour. If you go back to a palette, the cat keeps your custom coat for next
time.

### Seasons

The cats dress up for the time of year. Each season has its own settings, which
show while that season is active:

- **Christmas**, from 1 December to 6 January, with Santa hats and snow. It makes
  way for New Year in between.
- **New Year**, on 31 December and 1 January, with party hats and confetti.

### Petting

Rub the pointer back and forth over a cat. It holds still, closes its eyes and
purrs, with a small red heart rising above it. There is no setting for this.

### Placing the furniture

By default beds, posts and bowls pick their own spots. To place them yourself,
turn on arrange mode. On GNOME, switch on *Arrange on screen* in the settings.
On Windows, tick *Arrange furniture* in the tray menu, or press *Arrange on
screen…* in the settings window.

Drag a bed, post or bowl along the dock or taskbar to put it where you want it.
Pinned props get a thicker outline. Double-click a prop to hand it back to
automatic placement. The toolbar has *Reset all*, which returns every prop to
automatic, and *Done*, which ends arranging. Arrange mode also ends by itself
after two minutes without a press.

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
| `npm run dev` | Run a nested GNOME Shell in a window |

GNOME caches extension code, so after every change you need a full shell
restart. `npm run test:shell` and `npm run dev` avoid that.

## How it is built

- `src/core/` holds everything shared by both platforms: cat behaviour, the
  colony, beds, posts, the mouse, and the settings.
- `src/platform/gnome/` finds the dock and draws the cats inside GNOME Shell.
- `src/platform/win32/` finds the taskbar buttons and draws the cats in an
  Electron overlay on Windows.
- `tools/gen-sprites.ts` generates all the art as SVG. The output is committed,
  so installing needs no tools.
- A custom coat or an accessory is put together from that art while the cats
  run, once per cat and not per frame. GNOME keeps the result in the session's
  runtime directory, which is emptied when you log out. Windows keeps it in
  memory.
- `tests/` mirrors `src/`. The tests run on plain Node with small stubs for the
  GNOME APIs, and they run on any OS.

## Releasing

Merging a new version to `main` releases it. Bump `version` in `package.json`
and `package-lock.json` together:

```bash
npm version <new version> --no-git-tag-version
```

Once CI passes on `main`, GitHub Actions tags the commit `v<version>` if that tag
does not exist yet. It then builds the Windows installer, the portable zip, and
the GNOME extension zip, and attaches them all to the release. Installed Windows
apps download it on their own, so merge a version bump only when you mean to
publish.

If the automatic tag does not happen, push it by hand from the commit to release:

```bash
git tag v<version>
git push origin v<version>
```

## Licence

MIT.
