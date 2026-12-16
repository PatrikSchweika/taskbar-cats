# Adopt, shape and rehome individual cats

Date: 2026-12-15
Status: approved design

## Why

The settings ask for a number of cats and then list "Cat 1", "Cat 2", "Cat 3".
That feels like entering parameters for a simulation. It should feel like
creating individual characters: you take in a cat, get to know it, change how it
looks, and sometimes find it a new home.

## Goals

- Replace the cat count with an **Adopt** button and a remove button on each cat.
- Every cat is its own thing. Removing one never changes another.
- Every cat has a name and a look from the moment it arrives.
- Cats come first in the settings, and technical settings come last.
- GNOME and Windows offer the same things in the same words.

## Non-goals

- **Personalities.** They are a separate piece of work that builds on this one.
  Behaviour settings stay shared and unchanged here.
- Cats walking in when adopted and walking off when rehomed. That comes later.
- Reordering cats, more than eight cats, or opening settings by clicking a cat.
- New art.

**This has failed if** an existing user updates and finds a cat with a different
fur, name or size than it had, apart from unnamed cats gaining a name.

## What the user sees

### The list

This is the first group in the window. It replaces both *Colony* and *Each cat*.

```
Your cats                                        [ + Adopt ]
 (cat)  Miso    Calico, fluffy tail, bell            [x]  >
 (cat)  Pixel   Grey tabby, bobtail                  [x]  >
```

- Each row has the animated preview, the name, a one-line description and a
  remove button. Clicking elsewhere on the row opens that cat's page.
- The description names the fur, then the tail and accessory if it has them. A
  regular tail and no accessory are left out. A custom coat reads "Own colours".
- The remove button's tooltip is "Rehome Miso".
- With eight cats, *Adopt* is disabled and says "Eight cats is a full house."
- With one cat, its remove button is disabled and says "Your last cat can't be
  rehomed." The hide shortcut already covers wanting no cats for a while.

### Adopting

*Adopt* adds a cat at once, on screen too, and opens its page.

The new cat is random:

- **Name:** from a built-in list of at least 40, skipping names already in use.
- **Fur:** one of the six furs, preferring ones no current cat wears. Never
  custom colours.
- **Tail:** regular half the time, otherwise one of the other four.
- **Accessory:** one time in three, in one of a few colours that suit the art.
- **Size:** normal.

Its page has a **Surprise me** button that rolls the name and looks again. It
keeps the name if the user has typed or rolled one.

(Changed after review: at first the button went away for good once the user left
the page.) Every cat's page has it. For a cat that is not new it changes only the
fur, tail and accessory. It never changes the size, and the fur always differs
from the one before. A button by the name picks a random name nobody has.
**Undo**, next to *Surprise me*, takes back both, one press at a time, until the
page is left. It leaves alone a name that was typed since.

There is no cancel. Rehoming the cat is the way back.

### The cat's page

```
 <  Miso
              ( large live preview )
           [ Surprise me ] [ Undo ]

 Name         [ Miso                ] (random)
 Fur          (o) (o) (o) (o) (o) (o) (custom)
 Tail         [ Fluffy            v ]
 Accessory    [ Collar with bell  v ]   Colour [#]
 Size         [ Small | Normal | Large | Custom ]

              [ Rehome Miso ]
```

- Changes apply at once, as they do today.
- **Fur** is a row of small still pictures with readable names: Black, Calico,
  Grey tabby, Siamese, Orange tabby, White, and Custom. *Custom* opens today's
  pattern and colour controls, and starts from the coat the cat is wearing. A
  custom coat is still remembered when the user switches to another fur.
- **Size** is relative to the dock's icons: small is 75%, normal is 100% (today's
  Auto) and large is 130%. The result stays within 16 to 128 pixels.
- *Custom* opens an exact size from 16 to 128 pixels, and starts from about the
  size the cat had. A cat that already has an exact size keeps it and shows as
  *Custom*. (Changed after review: at first only those cats had the choice.)
- **Name** takes up to 24 characters. An empty name is not saved: the old one
  comes back when the user leaves the field, meaning the name it had when they
  entered it. Two cats may share a typed name. A longer name from an older
  version is kept until it is edited.
- "Auto" no longer appears anywhere for a cat.

### Rehoming

Pressing remove, in the list or on the page, rehomes the cat immediately. From
the page it also returns to the list. There is no confirmation box.

A message appears for about 8 seconds: **"Miso found a new home." [Undo]**. Undo
brings back the same cat, in the same place in the list, with everything it had.
Only the latest rehoming can be undone. Adopting or rehoming another cat, or
closing the window, ends the chance to undo.

### The rest of the window

Both platforms use this order: Your cats, Seasons, Behaviour, Mischief,
Furniture and toys, Technical (animation frame rate). Windows gets these group
headings, replacing its single long run of sliders. On Windows, a setting
that nobody has assigned to a group appears under Technical, so a new one can
still never go missing.

## Approaches

1. **One record per cat (picked).** Each cat's details live together with an
   identity of their own. The right cat leaves the screen, a removal is saved in
   one step, and personality later becomes one more field. It costs a one-time
   conversion and touches more code.
2. **Keep the six separate lists** and remove the same position from each. This
   is smaller, but GNOME saves the lists one at a time, so cats could briefly
   swap looks. Every new trait would need another list.

Plus and minus buttons on the existing count were ruled out, because minus could
only remove the last cat.

## How cats are stored

`Settings` gets `cats`, an ordered list that replaces `count`, `catNames`,
`catPalettes`, `catCoats`, `catAccessories`, `catTails` and `catSizes`.

| Field | Meaning |
|---|---|
| `id` | Short unique text. Never shown, never changes |
| `name` | Never empty |
| `fur` | One of the fixed furs, or `custom` |
| `coat` | The custom coat in today's text form, or empty. Kept while unused |
| `tail` | As today, empty for regular |
| `accessory` | As today, empty for none |
| `size` | `small`, `normal`, `large`, or an exact number of pixels from 16 to 128 |

The key is `cats` on both platforms. Windows stores a list of objects in its JSON
file. GNOME stores a list of strings (`as`), each holding one cat as JSON, so a
change to any number of cats is a single write.

Stored cats are treated as hostile input, like every other setting:

- An entry that is not an object is dropped, and entries after the eighth are
  ignored.
- A bad field falls back on its own: a name from the built-in list, the fallback
  fur, no coat, regular tail, no accessory, normal size.
- `custom` fur without a valid coat becomes the fallback fur.
- A missing or repeated `id` gets a new one.
- Repairs contain no randomness, so every reader of the same damaged data gets
  the same cats.

### Converting existing cats

When `cats` is missing or has no usable entry, the cats are made from the old
settings:

- The old count decides how many there are. Details stored beyond the count
  belonged to cats already removed, and are dropped.
- Auto fur becomes the actual fur the cat has now: its turn through the furs in
  alphabetical order, which is the order the manifest lists them in. A custom cat
  whose coat cannot be read is shown that same fur today, so it gets it too.
- Auto size becomes normal, and an exact size is kept.
- A cat without a name gets one from the built-in list.

The conversion contains no randomness, names and ids included. On GNOME the
extension and the settings window are separate programs and either may convert
first, so both must arrive at the same cats. Each saves the result once. On
Windows, a settings file that cannot be parsed is not overwritten by this save,
only by a change the user makes.

A fresh install takes the same path and starts with three named cats: black,
calico and grey tabby, as today.

The old GNOME keys stay in the schema, marked as replaced. They are read only for
this conversion and never written. Windows drops the old keys from its file once
it saves the new ones.

## On screen

The colony matches cats by `id` instead of by position:

- A cat whose record is gone is removed, after the existing clean-up that lets
  go of a dock icon it was shaking.
- A new record gets a new cat, placed the way new cats are placed today.
- Every other cat keeps its position and whatever it was doing.
- Cats later in the list are drawn over earlier ones, including after an undo puts
  one back in the middle. Hovering relies on that to pick the cat on top.

A cat's place in the list still decides where it stands when several gather
around the pointer. Name tags read the name from the cat's record.

## Shared and separate parts

These belong in `src/core`, with no platform code: reading and converting cats,
making a random cat (with the source of randomness passed in, for testing),
adopt, rehome and undo as changes to the list, the one-line description, size in
pixels, and the labels for furs, tails and accessories.

Each platform only draws the list and page and passes on clicks. GNOME supports
versions 45 to 50, so it must use the subpage and toast features its settings
window already has in 45.

## Checking it

- Conversion: untouched defaults, Auto fur past the sixth cat, custom coats,
  exact sizes, missing names, leftovers beyond the count, and that converting
  twice gives the same cats.
- Removing the first or middle cat leaves the others' look, position and state
  alone. This is the main regression test.
- Adopt at eight, rehome at one, and undo restoring the same cat in its place.
- Random cats are always valid and avoid names in use.
- Damaged stored cats never stop the app.
- The schema test covers the new key and the kept old ones.
- The Windows app cannot run on the development machine, so its window is
  checked by tests, type checks and CI. The GNOME window is checked by hand.

`docs/settings.md` and the README are updated to match. The version number is
left alone, because raising it publishes a release.

## Left to the builder

File layout, widget choices, exact colours and the names in the built-in list,
the styling of the Windows page, and the order of the work.
