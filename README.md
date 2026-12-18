# Taskbar Cats

Your dock is missing something. It's cats.

![Pixel-art cats nap, claw an app icon and chase a mouse along a dock](docs/images/hero.svg)

Taskbar Cats is a small colony of pixel-art cats that lives along the bottom of
your screen. They chase your pointer, claw your icons and fall asleep when you
get boring. They will not help you work.

Runs on **Ubuntu / GNOME** (GNOME Shell 45 to 50), **KDE Plasma** (6.6 and 6.8)
and **Windows**.

## What they get up to

| | | |
|:---:|:---:|:---:|
| ![A grey tabby chases a mouse](docs/images/chase.svg) | ![An orange cat sleeps in its bed](docs/images/nap.svg) | ![A white cat claws a scratching post](docs/images/scratch.svg) |
| **Hunt.** Your pointer is prey. So is the mouse that sometimes runs across the screen. | **Nap.** Stop moving and they doze off. Give them a bed and they'll use it. | **Scratch.** Your app icons, mostly. On GNOME the icon really shakes. Posts help a bit. |
| ![A calico cat eats from a bowl](docs/images/snack.svg) | ![Two cats play-fight](docs/images/play.svg) | ![A siamese cat purrs while the pointer strokes it](docs/images/purr.svg) |
| **Snack.** Put out a bowl and they get hungry. Rub the pointer over it to refill it. | **Play.** Bored cats chase, play-fight and groom each other. | **Purr.** Rub the pointer back and forth over a cat. You'll get a heart. |

## No two alike

Every cat has a temperament, and you can tell which without asking.

- **Lazy** cats nap while you work. Somebody has to.
- **Playful** cats start the games and get the zoomies.
- **Hunters** creep up on your pointer, wait, and pounce.
- **Aloof** cats ignore you and would like some space, thank you.
- **Gluttons** wait by the bowl. No bowl? They beg at your icons.
- **Easygoing** cats do a bit of everything, in no hurry.

A cat arrives with a character of its own. If it doesn't suit you, change it on
the cat's page. Try that with a real one.

## Dress them up

![Cats in six fur colours, then with a bow tie, a bell, a collar and custom coats](docs/images/wardrobe.svg)

Adopt up to eight cats. Each one turns up with a name and looks of its own, and
you take it from there: rename it, make it bigger or smaller, pick one of six
coats or mix your own colours. Add a collar, a bell or a bow tie if the cat
agrees. Hover over a cat to see its name. If it really doesn't work out, you can
find it a new home, and you get a few seconds to regret it.

![Cats standing and sitting with a regular tail, a bobtail, a long, a fluffy and a curled one](docs/images/tails.svg)

Tails come regular, bobbed, long, fluffy or curled, and go with any fur.

![Cats in Santa hats while it snows](docs/images/christmas.svg)

From 1 December to 6 January they wear Santa hats and it snows along the dock.

![Cats in party hats under falling confetti](docs/images/new-year.svg)

On 31 December and 1 January they swap them for party hats, and the snow for
confetti.

## Adopt some cats

Get the latest version from the
[releases page](https://github.com/PatrikSchweika/taskbar-cats/releases).

### Windows

Run `Taskbar-Cats-<version>-windows-x64-setup.exe`. It needs no admin rights and
keeps itself up to date.

The app is not signed, so Windows will warn you about it. Click **More info**,
then **Run anyway**. The cats then live in the notification area: right-click
their icon for settings. More in [docs/windows.md](docs/windows.md).

### Ubuntu / GNOME

1. Download `Taskbar-Cats-<version>-gnome-shell-extension.zip` and install it:

   ```bash
   gnome-extensions install --force Taskbar-Cats-*-gnome-shell-extension.zip
   ```

2. Log out and back in, so GNOME notices the cats.

3. Let them out:

   ```bash
   gnome-extensions enable taskbar-cats@patrikschweika.github.io
   ```

To update, do steps 1 and 2 again with the new zip.

### KDE Plasma

1. Download `Taskbar-Cats-<version>-kde-plasma.kwinscript`.

2. In System Settings, open **Window Management > KWin Scripts**, click **Install
   from File…** and pick it.

3. Tick **Taskbar Cats** and click **Apply**.

To update, do steps 1 and 2 again, then log out and back in. More in
[docs/kde.md](docs/kde.md).

## Herding them

Open the settings from the tray icon on Windows and KDE, or on GNOME with:

```bash
gnome-extensions prefs taskbar-cats@patrikschweika.github.io
```

Got a meeting? <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd> hides every cat, and
brings them back afterwards.

Every knob is explained in [docs/settings.md](docs/settings.md), including how to
drag the furniture around.

## Tinker

Want to build it yourself or teach the cats a new trick? See
[docs/development.md](docs/development.md).

## Licence

MIT. The cats remain their own masters.
