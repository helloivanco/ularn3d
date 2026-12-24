# Scanned surfaces

The stone, brick, timber, slate and grass in `public/textures/` come from
[Poly Haven](https://polyhaven.com), which publishes its scans under
[CC0](https://polyhaven.com/license): free for any use, no credit required.

| File | Poly Haven scan | Used for |
| --- | --- | --- |
| `floor` | `cobblestone_05` | Cave floors, volcano floors |
| `wall` | `castle_wall_slates` | Cave walls, town walls, houses |
| `rock` | `rock_face_03` | Volcano walls, boulders |
| `path` | `cobblestone_floor_08` | Town paths |
| `block` | `medieval_blocks_03` | Steps, altars, fountains, door frames |
| `grass` | `leafy_grass`, tinted greener | Lawn and meadow |
| `roof` | `roof_slates_02` | Roofs |
| `wood` | `brown_planks_03` | Doors, chests, timber |

`<name>.webp` is colour with ambient occlusion multiplied in, normalised to an
even brightness so the game can tint it. `<name>-n.webp` packs the bumps: the
normal in red and green, height in blue.

To rebuild them, save each scan's 1k JPGs as `<scan>_diff.jpg`, `_nor_gl.jpg`,
`_disp.jpg` and `_ao.jpg` in one folder, then run:

```
python3 scripts/build-surfaces.py <folder>
```
