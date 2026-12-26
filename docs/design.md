# Design

Three complete versions of the same product. Every mode works in each of them, and links at the foot of the page move between them. On a phone they are on My plays.

| | Game programme `/` (main) | Tactics room `/room` | Glass floor `/floor` |
|---|---|---|---|
| Idea | A match programme printed in two inks | A coach's room at night, court on the table | An LED court that shows where to shoot |
| Court | Two inks overprinted, canvas | 3D, three cameras | 150 x 141 lights, canvas |
| Real play | Orange | Solid chalk figures | White and red discs |
| Your version | Blue | Glowing translucent figures | Pink discs |
| Type | Dela Gothic One, Familjen Grotesk | Space Grotesk, JetBrains Mono | Archivo, Doto |
| What only it does | Where the two versions agree, the inks mix to dark | See the play from a player's eyes | Every tile is coloured by the value of a shot from there, live |

## Rules shared by all three

- Real and rewritten are always told apart by more than position: solid against ghost, or a second colour with its own meaning.
- The court is the largest thing on the screen. Panels sit beside it, or below it on a phone.
- The words say what a control does. "See what happens", not "Run simulation".
- Numbers come with their meaning: points per try, feet of space, percent.
- Nothing decorative moves by itself, except the play on the opening screen.

## Without a mouse

Players can be chosen with Tab and moved with the arrow keys. The timeline is a normal slider. Focus is always visible, and the reduced-motion setting is respected.

## Game programme

A printed match programme in two inks. In a replay, orange is the real play and blue is yours. They are printed over each other, so wherever the two versions agree the inks mix to dark, and only what you changed shows in colour.

There is no header bar. The menu is plain text at the foot of the page.

| Name | Value | Use |
|---|---|---|
| Orange | `#FF5B2E` | The real play, the cover, their moment |
| Blue | `#1746C9` | Your play, the Studio |
| Ink | `#1B1140` | Text, buttons, defenders on a result |
| Paper | `#F4F5F1` | Background |

- **Court** (`web/src/ui/print.tsx`): each ink is drawn on its own plate and multiplied onto the page. The canvas leaves 2.5 feet of paper around the court, so players on a sideline are never cut off, and it has its own pointer conversion for that reason.
- **Halftone:** the bigger the dot, the more often a defender was there across all the tries.
- **Timeline:** one block every half second. After a rewrite it splits into an orange row and a blue row where the two versions part.
- **Tally:** one mark per try, taken from the same average chances as the points, so the marks and the headline always agree.
- **Play drawings** in the lists come from `web/public/thumbs.json`. Run `etl/thumbs.py` again after changing the library.

This look has its own pages (`web/src/ui/Programme.tsx`), because its layouts differ too much for the shared panels. It is also the only one with a My plays page; the other two list saved plays inside the Studio and Clash. `/clipboard` still opens this look, because older share links point there.

## Tactics room palette

| Name | Value | Use |
|---|---|---|
| Night | `#0E1110` | Room |
| Turf | `#14201A` | Court and panels |
| Chalk | `#EFEADC` | Lines, text, the real play |
| Graphite | `#8A8A82` | Defenders |
| Ghost | `#5CF2D6` | Your version, main action |
| Heat | `#FF6B4A` | Rim, lost balls |

## Adding a look

Write a component that calls `S.scene()` inside `useFrames` and draws it, sends pointer positions to `S.down`, `S.move` and `S.up` in court feet, and renders `Nav`, `Hero`, `Panel` and `Timeline`. Then add a page, a stylesheet and an entry in `LOOKS`.
