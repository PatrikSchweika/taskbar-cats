# A temperament for each cat

Date: 2026-12-15
Status: approved design

## Why

The settings should feel like getting to know individual cats, not like tuning a
simulation. Today every cat behaves the same, and the Behaviour settings are a
panel of shared numbers. A temperament gives each cat a character you can
recognise by watching it, and "I want calmer cats" becomes "pick calmer cats".

This builds on the adopt and rehome work
(`2026-12-15-adopt-and-rehome-cats-design.md`), which gives each cat a record and
a page of its own. It was merged and released as 1.11.0 on 2026-12-16.

## Goals

- Each cat has one of six temperaments. Five have a habit no other cat has.
- You can tell the five apart without opening the settings.
- A cat's temperament is shown and can be changed on its page, on both platforms.
- The shared Behaviour numbers go away. Two switches stay.
- GNOME and Windows cats behave identically.

## Non-goals

- New art. The existing poses cover every habit.
- Custom temperaments, sliders per cat, or mixing two temperaments.
- Temperaments that change over time, or cats that like or dislike each other.
- Separate code per temperament. That may come later if they should differ more.

**This has failed if** an existing cat, on default settings, behaves differently
after the update without its temperament being changed, or if two temperaments
look the same on screen. One exception is accepted: see "New installs".

## Decisions made with the user

- Temperaments have habits of their own, not only different amounts.
- The six shared numbers are replaced by two switches. Custom values are lost,
  except that mouse attraction at 0 carries over.
- Existing cats become Easygoing, which is today's behaviour at today's defaults.
- A new install starts with a playful, a lazy and a hunter cat.
- It is built as a shared table (see Approaches).

## The temperaments

| Temperament | Line shown in the settings | Its own habit |
|---|---|---|
| Easygoing | A bit of everything, in no hurry. | None |
| Lazy | Ambles about and naps while you work. | Work-time naps |
| Playful | Starts the games and gets the zoomies. | Zoomies |
| Hunter | Stalks your pointer, then pounces. | Stalking |
| Aloof | Ignores your pointer and likes some space. | Keeping its distance |
| Glutton | Always hungry, never far from the bowl. | Waiting for food |

All of them still chase the mouse, hold still under the pointer, purr when
rubbed, claw icons and posts, and nap once you have been away for a while.

### Amounts

Easygoing is fixed: it is today's defaults. The rest are starting values, to be
tuned by eye as long as the order between temperaments holds.

| | Easygoing | Lazy | Playful | Hunter | Aloof | Glutton |
|---|---|---|---|---|---|---|
| Top speed (px/s) | 160 | 110 | 200 | 240 | 150 | 130 |
| Wandering pace, share of top speed | 0.55 | 0.4 | 0.55 | 0.55 | 0.55 | 0.45 |
| Pointer interest (0 to 100) | 60 | 30 | 60 | 100 | 0 | 40 |
| Notices the pointer within (px) | 260 | 160 | 260 | 500 | – | 260 |
| Naps once the pointer is still for (s) | 20 | 10 | 40 | 30 | 20 | 20 |
| Hungry after (s) | 1800 | 1800 | 1800 | 1800 | 1800 | 900 |
| Playfulness | 1 | 0.3 | 3 | 1 | 0 | 0.5 |
| Rest after a game (s) | 8 | 8 | 4 | 8 | 8 | 8 |

- A pace below half of top speed shows the walking pose, so a lazy cat visibly
  walks where others trot.
- **Every nap delay is above 0 and at most 60 seconds.** The app slows down only
  once all cats sleep, so a cat that never slept would keep it at full rate.
- **Playfulness** decides who starts games. The cat that starts one is drawn in
  proportion to it, and the chance of any game starting is today's default chance
  times the average playfulness of the cats ready to play. A cat at 0 never
  starts a game and is never picked as a partner.
- The mouse keeps today's default speed, whoever is chasing it.

### Habits

**Lazy: work-time naps.** Every 2 to 4 minutes, if it is not busy, it naps for 45
to 90 seconds although the pointer is moving. It goes to a free bed first, if
there is one. The pointer passing nearby does not wake it, and it is not picked
for a game. A mouse, hovering, petting or hunger ends the nap.

**Playful: zoomies.** Every 1.5 to 3 minutes, if it is not busy, it runs flat out
to whichever end of the floor is further away, for at most about 10 seconds. It
needs no other cat and no pointer.

**Hunter: stalking.** When the pointer comes within its range:

1. It runs until it is about 6 cat sizes away, then creeps at walking pace.
2. At about 1.5 cat sizes it stops and watches for a moment.
3. It springs forward and lands in the pounce pose by the pointer.
4. It watches the pointer, as other cats do, for 5 to 10 seconds before it can
   stalk again.

It must spring from a distance, because a cat with the pointer over it holds
still. So a stalk starts only when the pointer is at least 3 cat sizes away and
has moved since the last pounce. Otherwise the hunter follows and watches the
pointer as other cats do. It never backs away to make room, and never pounces
again at a pointer that has not moved. If the pointer gets away while it creeps,
it starts again from step 1.

**Aloof: keeping its distance.** When another cat has been settled (not walking)
within 1.5 cat sizes for about 2 seconds, it gets up and walks to a spot at least
4 cat sizes from every other cat, or the roomiest spot if there is none. It then
stays put for at least 10 seconds before it moves away again, so a crowded dock
does not keep it pacing. It does not do this while asleep.

**Glutton: waiting for food.** With bowls out, about half of its wanders end
beside a bowl, where it sits for 10 to 30 seconds. It does not claim the bowl, so
others can still eat. With no bowls, every 2 to 4 minutes it goes to the nearest
end of the dock's icons and sits up, begging, for about 5 seconds; with no icons
in sight it begs where it is. It is still never truly hungry without a bowl.

### What wins

Highest first. Everything not in bold is today's order.

1. The mouse
2. Petting
3. The pointer resting on the cat
4. Food
5. **A lazy cat's work-time nap**
6. The pointer nearby (for a hunter, this is stalking)
7. Napping because you are away
8. A game
9. **Zoomies, keeping distance, waiting for food**
10. Wandering, sitting and scratching

A habit starts only when nothing above it applies, and stops as soon as something
above it does. Changing a cat's temperament takes effect at once: a habit it no
longer has ends, and its hunger stays as it was. Timers start at a random point,
so two cats of one kind do not act in step.

## What the user sees

### The cat's page

*Temperament* is a drop-down directly under *Name*, listing the six in the order
above, with the chosen one's line beneath it.

```
 Name          [ Miso       ]
 Temperament   [ Lazy     v ]
               Ambles about and naps while you work.
 Fur           ...
```

### The list

The one-line description starts with the temperament: "Lazy calico, fluffy tail,
bell". With custom colours it reads "Lazy, own colours, bow tie". Easygoing is
named too.

### Adopting

A new cat gets one of the five with a habit, at random, preferring ones no current
cat has. Easygoing is never drawn, but can be picked.

*Surprise me* follows what it does for names. On a cat that was only just adopted
it rolls another temperament too, unless the user has picked one. On any other cat
it changes looks only, and the temperament stays. *Undo* beside it takes back a
rolled temperament with the rest.

### Behaviour

```
Behaviour
  Cats follow the pointer        [on]
  Cats play together             [on]
  Show names on hover            [on]
  Hide or show the cats   Ctrl+Alt+C
```

- **Cats follow the pointer** is new. Its hint is "Each in its own way. Off means
  they ignore it." Off sets every cat's pointer interest to nothing, so hunters
  do not stalk. Hovering and petting still work, and all cats still chase mice.
- **Cats play together** works as today. Off stops games but not zoomies.
- Removed: *Mouse attraction*, *Attraction radius*, *Top speed*, *Nap after*,
  *Play frequency*, and *Hungry after* from Furniture and toys.

Mouse visits, beds, posts, bowls, scratching, seasons and frame rate are
unchanged: they describe the room, not a cat.

## Approaches

1. **A shared table (picked).** Every cat runs the same logic. A core file
   describes each temperament as a row of amounts plus its habit. Easygoing is
   today's numbers with no habit, so tests can show those cats are unchanged.
   The cost is that the shared cat logic grows.
2. **Code per temperament.** Most freedom for very different characters, but each
   would have to handle the mouse, petting, food and sleep correctly.
3. **Habits run from outside the cats**, as games are. Ruled out: that suits
   pairs, while a habit belongs to one cat, and two controllers would compete to
   steer it.

The user chose 1 for now, with code per temperament as a later step if the
characters should differ more.

## Storage and existing users

- The cat record gets `temperament`: `easygoing`, `lazy`, `playful`, `hunter`,
  `aloof` or `glutton`. Missing or unknown reads as `easygoing`. That is the whole
  conversion for existing cats.
- **New installs.** When no cats are saved yet and no setting from before this
  version has been changed, the three starter cats are black and playful, calico
  and lazy, grey tabby and hunter. This is fixed, not random, so the GNOME
  extension and settings window agree. If any older setting has been changed, the
  cats made from the old settings are Easygoing. Someone who never changed a
  setting, and updates from a version without saved cats straight to this one,
  looks like a new install and gets the starters too. That is accepted. Releasing
  adopt and rehome first keeps it rare, because that version saves everyone's cats.
- `follow-pointer` is a new switch, on by default. If it has never been set and
  the old mouse attraction is 5 or less, it becomes off. (Today 1 to 5 already
  means the cats ignore the pointer.) The result is saved once. On GNOME the
  extension and the settings window may each do this first and must agree.
- The six removed settings leave `Settings`, and Windows drops them from its file
  on its next save.
- **On GNOME their keys stay in the schema**, marked as replaced, and are never
  written. Installing an update replaces the schema on disk while the old code
  runs until the next login. Locking the screen makes that old code open the
  schema again, and asking GSettings for a missing key aborts the whole shell.

## Details that are easy to miss

- **A sleepy cat with a bed must go to it, even with the pointer nearby.** Today
  a pointer left near the dock keeps pulling such a cat away from its bed, so it
  never falls asleep and the app never slows down. Hunters notice the pointer from
  further away and would make this common. The fix applies to every temperament.
  It changes nothing without a bed, so Easygoing cats on default settings still
  move exactly as today. A hunter likewise stops stalking once its nap delay is up.
- **Work-time naps do not count as "everyone is asleep".** Otherwise a lone lazy
  cat would stop the snow and slow the app while the user is working.
- **The hover rule needs the cat's own nap delay.** A pointer parked on a cat
  stops counting as hovering once the pointer has been still for that cat's delay,
  or the cat could never nap.
- **Easygoing cats must not use extra random numbers**, so a fixed sequence of
  them gives the same movement as today.
- Distances and speeds are in logical pixels or cat sizes, and are scaled for
  HiDPI the way today's are.

## Shared and separate parts

In `src/core`: the table, the habits (in a file of their own, so the cat logic
does not keep growing), reading and repairing the field, the random draw, the
names and lines, and the conversion of the old attraction value. Each platform
only adds the drop-down to its cat page and swaps the rows in its Behaviour group.

## Checking it

- Easygoing: with the same random numbers, the same path and poses as before,
  except that a sleepy cat with a bed now reaches it.
- Each habit happens for its temperament, never for another, and gives way to
  everything above it.
- A hunter pounces with the pointer low over the dock, not only high above it.
- Aloof cats settle down on a dock with eight cats.
- Every temperament, alone and mixed, falls asleep once the pointer is still, with
  and without beds, and with the pointer near the dock and far from it.
- One lazy cat napping at work leaves the snow falling.
- With both switches off: no following, no stalking, no games.
- A colony of only aloof cats never plays; a playful cat starts most games.
- Starter cats: untouched settings give the three above, twice in a row. Any
  changed older setting, or cats already saved without a temperament, give
  Easygoing.
- Conversion: attraction 0, 5, 6 and the default, and that a switch the user has
  set is never overruled.
- The schema test covers the new key and the kept ones.
- The Windows app cannot run on the development machine, so its window is checked
  by tests, type checks and CI. GNOME is checked by eye in a test shell started
  with `tools/test-shell.sh`, with one cat of each temperament.

`docs/settings.md` and the README are updated to match. The version number is left
alone, because raising it publishes a release.

## Left to the builder

File names, tuning of every amount and interval except Easygoing's, widget
choices, and the order of the work.
