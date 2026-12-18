# Taskbar Cats on KDE Plasma

The same cats as on GNOME and Windows, on a Plasma panel.

The cats are a script for KWin, the program that draws every window in Plasma.
There is one file to install, with no helper program and no administrator rights.

If your desktop has frozen, go to [If the desktop freezes](#if-the-desktop-freezes).

## What you need

Plasma on Wayland, in a version the cats have been run on:

| Plasma | Tried on |
|---|---|
| 6.8 | Plasma 6.8.4 from Fedora 45 |
| 6.6 | Plasma 6.6.7 from Ubuntu 26.04, as in the current Kubuntu LTS |

Both ran as a test desktop without a screen. Other versions have not been tried.
Plasma 5 and Plasma on X11 are not supported.

## Install

1. Download `Taskbar-Cats-<version>-kde-plasma.kwinscript` from the
   [releases page](https://github.com/PatrikSchweika/taskbar-cats/releases).
2. Open **System Settings > Window Management > KWin Scripts**.
3. Click **Install from File…** and pick the file.
4. Tick **Taskbar Cats** and click **Apply**.

Three cats turn up, usually within a few seconds and at most after half a minute.
They come back whenever you log in.

Or in a terminal:

```bash
kpackagetool6 -t KWin/Script -i Taskbar-Cats-*-kde-plasma.kwinscript
kwriteconfig6 --file kwinrc --group Plugins --key taskbar-catsEnabled true
```

Then log out and back in.

### Update

Install the new file the same way. In a terminal, use `-u` in place of `-i`. Then
**log out and back in**: until you do, KWin goes on running the old version.
Your cats and settings stay.

The tray menu shows the version that is running. Nothing checks for updates.

### Remove

In **KWin Scripts**, untick **Taskbar Cats** and click **Apply**. The cats leave
at once. To delete the script too, click the bin beside it and **Apply** again.

Or in a terminal, and then log out and back in:

```bash
kpackagetool6 -t KWin/Script -r taskbar-cats
```

Your settings stay behind in `~/.config/taskbar-cats.conf`.

## Use

Click the cat in the system tray to open the settings. They close when you click
somewhere else, and open again on the same page. Right-click the cat for **Hide
cats** and **Arrange furniture**.

There are two keyboard shortcuts. You can change both in **System Settings >
Keyboard > Shortcuts**, under KWin:

| Shortcut | Keys |
|---|---|
| *Taskbar Cats: hide or show* | Ctrl+Alt+C |
| *Taskbar Cats: settings* | None until you pick some. Useful if you have no system tray |

Every setting is explained in [settings.md](settings.md).

## What is different

The cats behave as they do everywhere else, and have the same settings and art.

- **Icons do not shake.** A script cannot move the panel's icons. The setting is
  shown but disabled.
- **Only running apps get clawed.** KWin does not know where pinned apps are
  until they run, so a bed or a post may stand in front of one. Move it with
  *Arrange furniture*.
- **Only this desktop's apps get clawed**, not those on other virtual desktops.
- **One panel has cats.** It is the bottom panel with the most running apps on
  it. If your panels are all at the top or the sides, the cats walk along the
  bottom of the screen and claw nothing.
- **The cats walk in front of menus**, such as the application launcher.
- **They hide** when the panel hides, and while a window is fullscreen on their
  screen. They are never on the lock screen.

## Good to know

- **With a panel that hides itself, *Arrange furniture* does not work.** The panel
  hides as soon as you leave it, and that ends arranging. Use the position
  sliders in the settings, or keep the panel visible while you arrange.
- **If the settings cannot be saved, nothing tells you.** If
  `~/.config/taskbar-cats.conf` cannot be written, your changes are gone the next
  time you log in.
- **If something goes wrong, the cats leave.** After three errors in a row, or
  when they slow the desktop down, they are gone until you next log in. KWin's log
  should say why: `journalctl --user -b | grep taskbar-cats`. We have seen these
  messages in KWin's output, but have not tried this command: the test desktops
  keep no journal.
- **Not tried:** touchscreens, touchpads, screen readers, and desktops in
  languages that read from right to left.

## If the desktop freezes

The cats run inside KWin. If they ever hang, the whole screen hangs with them. We
have not seen it happen. This is how to get out.

**1. Get to a text screen.** Try these in this order.

- **The keys.** They may well do nothing, as it is KWin that notices them, and KWin
  hangs. Press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F3</kbd> and log in with your
  user name and password.
- **`ssh`**, if this computer lets you in from another one. Nothing is lost by it.
- **The power button.** Hold it until the computer is off. **What you have not
  saved is lost.** Switch it on again. At the login screen, *before you log in*,
  press Ctrl+Alt+F3 and log in there.

If your computer logs you in by itself, there is no login screen, and the cats
load again. Then start it without a desktop, this one time:

1. Switch it on and open the boot menu. Hold <kbd>Shift</kbd> while it starts, or
   press <kbd>Esc</kbd> until the menu shows, then stop: one more may take you from
   the menu to a command prompt. On Fedora <kbd>F8</kbd> works as well.
2. Press <kbd>E</kbd> on the first entry. Go to the end of the line that begins
   with `linux` and add a space and `systemd.unit=multi-user.target`.
3. Press <kbd>Ctrl</kbd>+<kbd>X</kbd>, and log in on the text screen.

**2. Turn the cats off:**

```bash
kwriteconfig6 --file kwinrc --group Plugins --key taskbar-catsEnabled false
```

**3. Get back to the desktop.** If you switched the computer off, type
`systemctl reboot` and log in as usual.

If the frozen desktop is still running, restart KWin:

```bash
pkill -KILL -x kwin_wayland
```

KDE's programs stay open. Others may close and lose what was not saved. The panel
and the wallpaper may be gone, and not come back by themselves. This starts them
again:

```bash
systemctl --user restart plasma-plasmashell
```

If you came by the keys, press Ctrl+Alt+F1 or F2 to see the desktop.

If that does not help, this ends your whole session and **closes every program**.
It can take two minutes:

```bash
loginctl terminate-user $USER
```

Please [report it](https://github.com/PatrikSchweika/taskbar-cats/issues), with
your version of Plasma.

**What was tried.** On test desktops that were made to hang, with the Plasma of
Fedora 45 and of Kubuntu 26.04: turning the cats off, and restarting KWin. The
panel and the wallpaper were gone after that, until we started `plasmashell` by
hand.

**What was not.** Those desktops have no text screens, no boot menu and no
systemd. So the keys, `ssh`, the boot menu, both `systemctl` commands and
`loginctl` are untried, and so is restarting KWin from another text screen. The
steps for the boot menu are from what Fedora and Ubuntu users are told.

## How it fits together

```
src/platform/kde/
  kde.ts                The one module that QML imports.
  app.ts                Runs the cats. Takes what is on the desktop, and returns
                        what to draw.
  desktop.ts            Decides which panel, which buttons, and when to hide.
  guard.ts              Stops the cats after errors, or when they are slow.
  store.ts              Reads and writes the settings.
  popup.ts              What the settings show and do.
  arranging.ts          The same for arranging the furniture.
  ui/                   QML. Draws, and passes clicks on. It decides nothing.
```

Some choices worth knowing:

- **A script, not a panel widget.** A widget cannot see the pointer.
- **The settings are a popup.** KWin gives the keyboard to no other window that a
  script opens.
- **Qt's JavaScript is older than Node's and has bugs of its own.** The build
  fails on what it cannot run. In Plasma 6.6, a generator or an async function in
  the script crashes KWin.
- **The pictures are part of the script.** QML may not read files.

To build it and try it without touching your own desktop, see
[development.md](development.md).
