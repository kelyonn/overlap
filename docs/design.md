# Design

Three complete versions of the same product. Every mode works in each of them, and the switcher in the header moves between them.

| | Tactics room `/` | Clipboard `/clipboard` | Glass floor `/floor` |
|---|---|---|---|
| Idea | A coach's room at night, court on the table | The clipboard in a time-out | An LED court that shows where to shoot |
| Court | 3D, three cameras | Hand-drawn marker, canvas | 150 x 141 lights, canvas |
| Real play | Solid chalk figures | Blue Os and red Xs | White and red discs |
| Your version | Glowing translucent figures | Green marker | Pink discs |
| Type | Space Grotesk, JetBrains Mono | Shantell Sans | Archivo, Doto |
| What only it does | See the play from a player's eyes | Clearest to draw on | Every tile is coloured by the value of a shot from there, live |

## Rules shared by all three

- Real and rewritten are always told apart by more than position: solid against ghost, or a second colour with its own meaning.
- The court is the largest thing on the screen. Panels sit beside it, or below it on a phone.
- The words say what a control does. "See what happens", not "Run simulation".
- Numbers come with their meaning: points per try, feet of space, percent.
- Nothing decorative moves by itself, except the play on the opening screen.

## Without a mouse

Players can be chosen with Tab and moved with the arrow keys. The timeline is a normal slider. Focus is always visible, and the reduced-motion setting is respected.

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
