# Design

Overlap looks like a match programme printed in two inks. In a replay, orange is the real play and blue is yours. They are printed over each other, so wherever the two versions agree the inks mix to dark, and only what you changed shows in colour. Type is Dela Gothic One for headlines and Familjen Grotesk for everything else.

## Rules

- Real and rewritten are always told apart by more than position: each has its own colour, and that colour means the same thing everywhere.
- The court is the largest thing on the screen. Panels sit beside it, or below it on a phone.
- The words say what a control does. "See what happens", not "Run simulation".
- Numbers come with their meaning: points per try, feet of space, percent.
- Nothing decorative moves by itself, except the play on the opening screen.

The two sports share one design. The switch sits on the opening screen and, on larger screens, at the foot of every page.

## Without a mouse

Players can be chosen with Tab and moved with the arrow keys. The timeline is a normal slider. Focus is always visible, and the reduced-motion setting is respected.

## The parts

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

- **Passes:** dashed arrows. With more than one, each carries a number for its place in the order.

The pages are in `web/src/ui/Programme.tsx`. `/clipboard`, `/room` and `/floor` were earlier designs; they open the same app, so older share links still work.
