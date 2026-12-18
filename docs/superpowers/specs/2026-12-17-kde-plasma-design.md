# Taskbar Cats on KDE Plasma

Date: 2026-12-17
Status: built. Tried on Plasma 6.8.4 and 6.6.7, in test desktops only

## Why

The cats run on GNOME and Windows. Someone on KDE Plasma, the other big Linux
desktop, cannot have them. Nearly all of what makes them cats is already shared,
so KDE needs a new place to draw them and a new settings window, not new cats.

## Goals

- The same cats on a Plasma panel, with the same behaviour, art and settings.
- One file to install. No helper program, no compiler, no administrator rights.
- No change to how the cats behave or are stored on GNOME and Windows.

## Non-goals

- Shaking the real icon while a cat claws it. A KWin script cannot do it.
- Clawing pinned apps that are not running. KWin does not know where they are.
- Plasma 5, and Plasma on X11.
- Cats on more than one panel at a time.
- A listing in the KDE Store, and automatic updates. Both can come later.
- New art or new behaviour.

**This has failed if** the cats make the desktop stutter, or an error in them
takes it down. The script runs inside KWin, which draws every window, so a fault
there is far worse than one in an ordinary app.

## Approaches

1. **A KWin script (picked).** KWin, KDE's window manager, runs our code and
   draws the cats in a window of its own. It knows the pointer, the panel and the
   taskbar buttons of running apps. It costs the two limits above.
2. **A panel widget.** It could reach pinned apps and probably shake icons. It
   cannot see the pointer, so it would need a KWin script and a helper program as
   well, and it would depend on the inside of Plasma's task manager.
3. **The Windows app, adapted.** It would reuse the settings window. It adds about
   130 MB, is awkward to place on Wayland, and still needs a KWin script.

### Where the settings live

KWin never gives the keyboard to an ordinary window opened by a script: in the
test, typing went into the app behind it. Popup windows are the exception.

1. **A popup opened from a tray icon (picked).** Everything stays in one package.
   It has no title bar and closes when you click elsewhere.
2. **A separate settings app.** A normal window, but a second thing to install, and
   the two would have to talk to each other.
3. **KDE's built-in page for script settings.** It is a fixed form. It cannot list
   cats or show live previews.

## What was tested

A throwaway version ran the real `src/core/` on Plasma 6.8.4 with Qt 6.12, on
Wayland, in a container.

| Works | Detail |
|---|---|
| Drawing above the panel | Also at 150% scale, and after moving the panel to a second monitor |
| Pointer, hover tags, clawing | Clicks pass through to the taskbar |
| Hiding | Shortcut, fullscreen app, overview, auto-hidden panel |
| Saving | Through Qt's `Settings`; survives a session restart |
| Settings popup | Typing, buttons and a drop-down |
| Tray icon | Left click and right-click menu |
| Dragging furniture | With a small extra window over the piece; the rest of the panel stays clickable |
| Cost | About 0.2 to 0.9 ms per tick, 3% of one core with three cats awake |

Not tested: other Plasma versions, the lock screen, an auto-hidden panel sliding
back in, panels on other edges, several panels, and installing from System Settings.

### Tried since, with the finished script

On Fedora 45 (Plasma and KWin 6.8.4, Qt 6.12.1) and Ubuntu 26.04, as in the current
Kubuntu LTS (Plasma and KWin 6.6.7, Qt 6.10.2), in containers without a screen:

| Case | Result |
|---|---|
| Plasma 6.6 | Works, after the fixes below |
| Installing from System Settings | Works on both. The cats are back after a new session. A new version installs over the old one, but the old one runs until the next login |
| Lock screen | No cats, on both. They are back after unlocking |
| Auto-hidden panel | The cats slide away and back with it, on both. Arranging from the tray menu ends before it starts, as the panel hides when the pointer goes to the menu |
| Panel on the left, the right and the top | The cats roam the bottom of the screen and claw nothing. Only the left was tried on 6.6 |
| Two bottom panels on two screens | One has the cats, and they stay when an app moves to the other screen. 6.8 only |
| Floating panel, panel with titles, virtual desktops | Work. The last two on 6.8 only |
| A script that hangs KWin | The desktop freezes and ignores a polite end. Turning the script off and killing KWin brings it back, with KDE's programs still open. The panel and the wallpaper are gone until `plasmashell` is started again. The keys to reach a text console could not be tried |

Plasma 6.6 needed these:

- Its Qt crashes KWin soon after a generator or an async function has run, and
  mixes up the parameters of a function that takes two of them apart. The code
  has none of these any more, and the build fails on them.
- KWin before 6.7 does not heed the flag that lets clicks through a window. The
  strip also sets `outputOnly`, which it does heed.
- KWin before 6.7 gives its own windows an eighth of each turn of the wheel.

What holds KWin up, asked from outside with `tools/test-plasma.sh held`. The
containers draw with the graphics card of the computer they run on:

| When | Plasma 6.8 | Plasma 6.6 |
|---|---|---|
| Loading after an install, once | 26 ms | 11 ms |
| A later login, once | 18 to 25 ms | 15 ms at most |
| Opening the settings for the first time | 17 to 20 ms | 23 to 25 ms |
| Opening them again | 3 ms | 3 ms |
| Opening a cat's page, scrolling, picking a colour, "Surprise me" | 13 ms at most | 12 ms at most |
| Adopting a cat | 14 ms | 17 ms |

- So the limit of about one frame holds for adopting a cat and for its page. It does not
  for three things that happen once in a session. 12 to 14 ms of the first opening
  is Qt drawing a window for the first time. A plain window with none of our code
  takes 8 to 12 ms to open.
- The login row is from timers in KWin, as nothing can ask it that early.
- The debug build said 25 to 34 ms while the settings were in use. That was the
  measuring: while QML animates something, Qt runs timers once a frame. A plain
  window that scrolls gives readings that are also over 20 ms, while KWin answers
  within 1 ms.

Not tried: a real computer, Plasma 6.7, touchscreens, touchpads, screen readers,
and right-to-left desktops.

## What the user sees

### Installing

Download `Taskbar-Cats-<version>-kde-plasma.kwinscript`. In System Settings open
*Window Management > KWin Scripts*, choose *Install from File*, tick *Taskbar
Cats* and apply. The same with `kpackagetool6` is documented for the terminal.
Three cats turn up, as on the other platforms, and come back at every login.
Updating is installing the new file, and settings are kept. Unticking the script
removes the cats, the tray icon and every window at once.

### On the panel

- The cats walk along the bottom of the screen that holds the panel.
- They claw the buttons of running apps. Grouped windows count as one button.
- Auto size follows the button's shorter side, as on Windows.
- KDE often has no app buttons at all: after login, and whenever the last window
  closes. The cats and furniture then keep the size and places they had. The last
  button size and the stretch of panel the buttons took up are saved, so this
  holds after a login too. Before any button has ever been seen, the size is the
  panel's height, and the furniture may settle once when the first app opens.
- Beds and posts may stand in front of pinned apps, because the script cannot see
  them. Arrange mode is the way to move them.
- Cats and name tags are drawn over open menus, such as the tray's own.

**Which panel.** The bottom panel holding the most buttons of running apps. With
no buttons anywhere, the bottom panel on the primary screen, then any other bottom
panel. With panels only on other edges, the cats roam the bottom of that panel's
screen and claw nothing, as on Windows. With no panel at all they do the same on
the primary screen.

A choice made with no buttons anywhere, as right after login, is provisional: it
is made once more when the first button appears. After that it stays until panels
or screens change, so opening and closing apps never moves the cats to another
screen.

**When they hide.** When the panel hides, when a fullscreen window is on the
panel's screen and on the current desktop, and when the user hides them. A
fullscreen window on another screen does not count. They are never shown on the
lock screen. KWin leaves them out of the overview by itself, so the script neither
notices the overview nor ends arrange mode for it.

### The tray icon

Left click opens the settings. Right click has:

```
 Settings…
 [ ] Hide cats
 [ ] Arrange furniture
 ---------------------
 Version <version>
```

There is no *Quit* or *Start at login*: System Settings turns scripts on and off.
Without a system tray, the settings can still be opened with a KDE shortcut named
*Taskbar Cats: settings*, which has no keys assigned at first.

### The settings popup

It opens above the panel, near the right edge of the panel's screen. It is about
480 by 640 pixels, never larger than the screen, and scrolls.

```
 +--------------------------------------+
 | Taskbar Cats                     [x] |
 |                                      |
 | Your cats                  [+ Adopt] |
 |  (cat) Miso   Calico, bell     [x] > |
 |  (cat) Pixel  Grey tabby       [x] > |
 |                                      |
 | Seasons                              |
 | Behaviour                            |
 | Mischief                             |
 | Furniture and toys                   |
 | Technical                            |
 +--------------------------------------+
```

The list, the cat's page, the groups, the order and the wording are those of the
Windows settings window, with "panel" for "taskbar". The differences:

- It closes with Escape, its close button, or a click elsewhere. Reopening it
  returns to the page it was on, at the same scroll position.
- A name being typed is saved when the popup closes, under the usual rule that an
  empty name brings the old one back.
- Rehoming can be undone for its full eight seconds, even if the popup was closed
  and reopened. A stray click outside must not make it final.
- **Colours** are picked inside the popup: a swatch opens hue, saturation and
  brightness sliders and a `#rrggbb` field in place. KDE's own colour window is
  an ordinary window, and the popup would close under it.
- **The hide shortcut** belongs to KDE. The row says it is Ctrl+Alt+C unless
  changed, and where to change it: *System Settings > Keyboard > Shortcuts*.
- **Shake the scratched icon** is shown, disabled and explained, as on Windows.

### Arrange mode

It starts from the tray menu or the settings, which closes the popup. It has the
same toolbar, hints, outlines, double-click and two-minute timeout as the others.
Only the furniture and the toolbar take the mouse. Hiding the cats, a hidden panel
or a fullscreen window ends it.

## Staying safe inside KWin

- Every tick is guarded. An error is logged, and after three failed ticks in a row
  the cats stop and leave the screen until the script is next loaded.
- So are slow ticks: ten in a row over 50 ms stop the cats the same way.
- **A risk that stays:** nothing can interrupt a tick that never ends, and it would
  freeze the desktop. The loops in `src/core/` are checked for this, and tests run
  the colony with broken settings and with tiny, huge and missing panels.
  `docs/kde.md` says how to turn the script off from a text console. KWin itself
  handles Ctrl+Alt+F3, so the keys most likely do nothing while it hangs. Then the
  way there is to restart the computer and press them before logging in.
- A tick averages under 2 ms with eight cats on an ordinary laptop. When every cat
  is asleep the rate drops to 4 a second, as elsewhere.
- Dressing a cat makes dozens of pictures. That work is spread out, so that
  adopting a cat or opening a cat's page never holds KWin for more than about one
  frame (16 ms) at a time.
- While the popup is closed, its previews do no work.
- Nothing the script does waits on the network, another program or a lock.

## How it is built

The technical calls here are mine, based on the test.

- **`src/core/` gets one addition:** a platform may pass the last known button size
  and stretch, used for sizing and for placing furniture while there are no
  buttons. GNOME and Windows do not pass it and behave exactly as before.
- **Settings text and rules are shared, not copied.** The labels, hints, groups and
  the eight-second undo live in the Windows window today. They move to `src/core/`,
  next to `catText.ts`, and Windows uses them from there with no visible change.
  The setting labels that name the taskbar take the platform's word for it.
- **Compiling the core.** Qt's JavaScript is older, so it is compiled for ES2016 and saved as `.mjs`. `Object.hasOwn`, `Array.prototype.at` and
  `Array.prototype.flatMap` are added by a small module that loads before
  everything else. The build fails if the output uses a built-in Qt lacks and that
  module does not add.
- **`src/platform/kde/`** holds the KDE side. Decisions are TypeScript and tested
  on plain Node: which panel, which buttons, when to hide, reading settings. QML
  only draws, and passes KWin's facts in.
- **The art** is bundled into one module at build time, because QML may not read
  local files. Cats are composed by `core/wardrobe.ts` into `data:` URLs, as on
  Windows. Changing frames must never blank a cat.
- **Windows**, each created without a parent, since Qt hides it otherwise:
  - the strip the cats are drawn on, always click-through. KWin reads that flag
    only when a window is created, so it cannot be switched later.
  - a handle, shown over one piece of furniture while arranging, that takes the
    press. The drag follows KWin's pointer position. The toolbar is another.
  - the settings popup.
- **Button positions** come from each window's `iconGeometry`. If the panel shows
  titles beside the icons, only the square at the icon's end of the button counts,
  so cats claw the icon and not the text.
- **Settings** are one JSON text, with the same keys and checks as the Windows
  file, stored through Qt's `Settings` in `~/.config/taskbar-cats.conf`. Text that
  cannot be read gives the defaults and is left alone until the user changes
  something. The stored `toggle-hotkey` is kept but not used.
- **The tray icon** uses `Qt.labs.platform`, which Qt calls experimental. It loads
  separately, so that if it ever disappears only the icon is lost.
- **The script's id is `taskbar-cats`** and never changes, or updates would install
  a second copy.

## Building, testing and releasing

- `tools/kde.ts`, next to `tools/win32.ts`, with `npm run kde:build`, `kde:pack`
  and `kde:install`. Output goes to `build-kde/` and `dist/`, and must not disturb
  the other platforms' files. `tools/zip.ts` writes the package.
- `tools/test-plasma.sh` starts, stops, points, clicks and takes screenshots in a
  Plasma container, like `tools/test-shell.sh` does for GNOME. It has no network
  and a 4 GB memory limit, and needs Docker and a graphics device. `PLASMA_IMAGE`
  picks between the newest Plasma and the one in the Kubuntu LTS. `CLAUDE.md`
  gets the matching rule: start headless Plasma only this way, and stop it after.
- CI type-checks, tests, builds and packs the script on every pull request, and
  checks the package's shape. It does not run Plasma, because the CI machines have
  no graphics device. Running it is a manual step before a release.
- The release workflow attaches the package and adds its row to the download table.
- New `docs/kde.md`. The README, `docs/settings.md` and `docs/development.md`
  mention KDE wherever they name the platforms.

**Supported versions** are only those it has been run on: Plasma 6.8, and 6.6 from
the current Kubuntu LTS.

This work does not change the version number, because merging a new one publishes a
release.

## Order of work

Each step leaves something that runs:

1. Moving the shared settings text and rules out of the Windows window, on its own,
   so that Windows can be checked before anything else changes.
2. The build, and cats on the panel with default settings.
3. Choosing the panel, hiding, the shortcut, and saved settings.
4. The tray icon and the settings popup.
5. Arrange mode.
6. Packaging, CI, the second Plasma version and the docs.

## Done when

- On a fresh Plasma 6.8, installing the file from System Settings brings three cats,
  and they are back after logging out and in.
- Everything in `docs/settings.md` works, except where this document says not.
- Each case under "Not tested" has been tried, and the result is in `docs/kde.md`
  if a user would notice it.
- A deliberate error in a tick removes the cats and leaves the desktop working.
- Turning the script off leaves no window, icon or timer behind.
- The GNOME and Windows tests pass, changed only where code they import has moved.

## Left to the builder

File names inside `src/platform/kde/`, how the QML is divided, how the composing
work is spread out, the look of the popup within KDE's own style, the tray picture,
and the contents of the container image.
