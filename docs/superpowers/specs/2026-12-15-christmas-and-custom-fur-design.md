# Christmas, accessories and custom fur: design

## What was asked for

> * Seasonal touches like hats or snow, plus collars and accessories. The SVG
>   sprite generator makes these fairly easy to add. Only christmas for now.
> * Custom fur colours chosen in settings instead of fixed palettes.

Decided by the user on 2026-12-15:

- Accessories are a per-cat setting all year. Christmas adds hats and snow.
- The six palettes and Auto stay; "Custom" joins them. Saved choices keep working.
- Christmas follows the date by default, with a setting to force it on or off.

## What you see

**Each cat** gains, in both settings windows:

- *Fur palette*: Auto, the six palettes, or **Custom**. Custom shows a pattern
  (plain, stripes, points, patches) and three colours: fur, markings, eyes. It
  starts from what the cat wears at that moment, and is remembered when the cat
  goes back to a palette. Belly, outline and nose shades are derived.
- *Accessory*: none, collar, collar with bell, or bow tie, with a colour.

**Christmas**: *Automatic* (1 December to 6 January, the default), *Always on*
or *Off*. While on, every cat wears a Santa hat and pixel snow falls in a strip
above the dock. *Snow* has its own switch, on by default. Snow stops while
every cat is asleep, so the simulation can drop to its drowsy rate.

The per-cat previews show the coat, accessory and hat the cat will really wear.

## Approaches

1. **Compose looks at run time from the committed frames (chosen).** A *look*
   is a coat plus accessory layers. The generator tags each colour group with
   its cell role, and draws each accessory as its own transparent frames. The
   first time a look is worn, the frames are recoloured and layered into new
   SVGs, once. One picture per cat, so hats fit any coat.
2. Bake every combination: cannot cover free colours.
3. Draw accessories as separate actors: twice the actors to place each tick,
   and custom colours still need recolouring.

## Constraints

- Nothing new is reactive or takes the mouse.
- No composing per tick, and no blocking file access in the shell.
- A stock palette with no accessory uses today's files, with no extra work.
- Colours reach SVG markup only as `#rrggbb` that passed a strict check; junk
  falls back to Auto or no accessory.
- St only scales an SVG crisply from a file, so GNOME writes composed frames to
  the user's runtime directory (tmpfs, cleared at logout).
- `src/platform/gnome/sprites.ts` and `extension.ts` change as little as
  possible: unfinished work elsewhere touches them.
- No version bump.

## Not included

Other seasons, hats as a year-round accessory, snow that settles, decorated
furniture, accessories on the mouse.
