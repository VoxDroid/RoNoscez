# Design

RoNoscez should feel as if Roblox had built it. If a panel stands out, it is
wrong.

## On Roblox

- Use Roblox's variables for color, never fixed values. The names are in
  [`base.css`](../src/styles/base.css).
- Copy the sizes of the neighbours: 24, 32 and 40 px controls, the font of the
  page.
- Two things are ours: the **leaf**, a shape with two opposite corners rounded, for
  pills and buttons that RoNoscez adds, and the **eye**. Everything else has
  Roblox's 8 px corners.
- Brand colors only for the eye and for the one button of a page that matters most.
- Do not write "RoNoscez" on panels.
- Show a skeleton of the final size while loading, so nothing jumps.
- Motion shows where something came from or went, and never makes anybody wait:
  120 ms for a change of color, about 200 ms for something that opens, 260 ms for
  the menu on the left, and up to 600 ms only for the line of a chart that draws
  itself. All of it starts fast and ends slowly, `cubic-bezier(0.2, 0, 0, 1)`.
- Only `translate`, `scale`, `opacity` and `clip-path` move, not sizes or margins,
  so the page is not laid out again for every frame.
- What opens with motion also closes with it, a little faster.
- No motion for people who asked their system for less.

## Words

Short, plain, no jargon: "Quiet server", not "Lowest occupancy". Say what
happened and what to do: "Roblox asks for a short break. Try again in a moment."
American spelling, as Roblox does.

## The eye

The pupil is a lowercase n, and it opens the more there is to know. It is drawn by
[`eye()`](../src/ui/eye.ts) and always stands next to words that say the same,
because a picture alone says nothing to a screen reader.

| Step | Looks like | Means, for example                                   |
| ---- | ---------- | ---------------------------------------------------- |
| 0    | a slit     | the server is full, nobody was seen, nothing is here |
| 1    | half open  | some room, seen within a day                         |
| 2    | wide open  | plenty of room, online now, a switch that is on      |

## Brand

| Name    | Value     | For                                  |
| ------- | --------- | ------------------------------------ |
| Iris    | `#4A2BE0` | the mark                             |
| Petal   | `#D8CEFF` | the lid of the eye, quiet surfaces   |
| Saffron | `#FFB81F` | the iris of the eye, the main button |
| Pupil   | `#170B45` | text on saffron and petal, the pupil |

Everything is flat: no shadows, gradients or 3D.

## The settings page

It has its own look, called **Dusk**: the brand colors with the light turned down,
on lilac grays, in light and in dark. The values are at the top of
[`options.css`](../src/options/options.css). Nothing on it is pure white or a
strong color over a large area.

- **The sketch.** On the left is a picture of Roblox with every feature where it is
  on the site: filled when it is on, dashed when it is off, saffron when it is the
  one you point at. A new feature needs a place in
  [`sketch.ts`](../src/options/sketch.ts), and a test says so.
- **The switch is the eye.** It is shut, or wide open with the n for a pupil. The
  words next to it are part of the switch.
- **The leaf** is the shape of everything that can be pressed, and of the list
  itself.

The sketch is a shortcut and says nothing that the list does not, so screen
readers and the keyboard skip it. It goes away when the window is too narrow.

Headings are set in Gabarito, whose arches look like the pupil, and the rest in
Figtree. Both are [free to use](../assets/fonts/OFL.txt) and part of the extension.
Pages of Roblox keep Roblox's font.

## Artwork

[`mark.svg`](../assets/icons/mark.svg) is the only source.
`node scripts/art.ts` makes the icons of every size from it.
`node scripts/shots.ts` takes the pictures for the README on roblox.com, signed
out.
