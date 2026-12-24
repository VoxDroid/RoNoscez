# Design

RoNoscez should feel as if Roblox had built it. If a panel stands out, it is
wrong.

## On Roblox

- Use Roblox's variables for color, never fixed values. The names are in
  [`base.css`](../src/styles/base.css).
- Copy the sizes of the neighbours: 24, 32 and 40 px controls, 8 px corners, the
  font of the page.
- Do not write "RoNoscez" on panels, and do not use the brand colors there.
- Show a skeleton of the final size while loading, so nothing jumps.
- No animation above 200 ms, and none for people who asked for less motion.

## Words

Short, plain, no jargon: "Quiet server", not "Lowest occupancy". Say what
happened and what to do: "Roblox asks for a short break. Try again in a moment."
American spelling, as Roblox does.

## Brand

Only for the icon and the settings page.

| Name     | Value     |
| -------- | --------- |
| Ink      | `#0C0E14` |
| Cream    | `#FFF3DC` |
| Marigold | `#FFA51F` |
| Amber    | `#F07F13` |
| Coral    | `#F2543D` |

## Artwork

`node scripts/art.ts` renders everything with Blender 5.1 in the background and
writes the final sizes to `assets`. Set `BLENDER` if the program is not found.
Materials and light are shared in [`kit.py`](../design/blender/kit.py).

`node scripts/shots.ts` takes the pictures for the README on roblox.com, signed
out, and makes the owl at its top.
