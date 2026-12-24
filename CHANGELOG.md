# Changelog

Player-facing notes for **Ularn 3D**. The marketing [What’s New](https://ularn-3d.vercel.app/changelog/) page mirrors recent entries below. Full release artifacts (Windows builds and checksums) live on [GitHub Releases](https://github.com/helloivanco/ularn3d/releases).

When shipping a product version, add a short entry here and on `/changelog/`, then bump with `npm version patch|minor|major`.

## 1.15.0 — A world you could touch

- Stone, brick, slate, timber, grass and cobbles are now real surfaces, photographed and measured, with true bumps, joints and wear. They run on from tile to tile without stretching
- The lantern casts real shadows: walls, creatures, chests and pillars block its light, corners are darker, and damp stone glints as you pass
- Torches burn on the cave walls and light the stone around them
- The volcano's floor glows with molten rock deep in its cracks
- The town has low afternoon sun, long soft shadows, a thick swaying lawn, trees with real leaves and needles, scanned boulders and a rippling lake
- Creatures and heroes have smoother joints, better proportions, natural colours, and skin, cloth and metal with fine texture. Their ground arrows and your gold ring are unchanged
- Doors, chests, fountains, altars, stairs and houses are rebuilt with worn edges, iron bands and turned stone
- Going into the caves, and meeting a creature for the first time, no longer makes the game hesitate: that work is now done ahead of time while nothing is happening
- Balanced is still the default, still draws nothing while nothing moves, and lowers its resolution by itself if a computer struggles

## 1.14.2 — Travel that keeps going, caves you can read

- Clicking to travel always takes you at least one step, even with a creature nearby, so you are never stuck. Travel now pauses only when something changes: a creature comes near, moves toward you or follows you, or arrives right beside you (or you are hurt)
- "Near" means a short walk away, so a creature on the far side of a wall no longer stops you
- Travel takes the straight route instead of zig-zagging between equally short paths
- Creatures are easy to spot again, as they were in 1.3.19: each stands on a small ground arrow showing where it is and which way it faces, and small creatures such as gnomes, kobolds and lemmings stand larger, about as tall as you, without spilling off their square
- Your hero stands in a gold ring again, so you find yourself at a glance among creatures, loot and the cave's shadows
- The lantern lights far more of the cave: everything within about three steps is fully lit and only the far edges of the screen dim, so you can read the cave as easily as in 1.3.19 with a touch of shadow at the edges
- Walls now lower in front of any creature, item, chest, staircase or fountain you know about, not only in front of you, so nothing hides behind a wall
- On Balanced the game stands still while nothing moves and draws nothing, as in 1.3.19, so it stays light on laptops and batteries. Cinematic keeps creatures and loot gently moving between turns

## 1.14.1 — No bare page

- Opening the game, or starting a new expedition, never flashes the page's raw text before it is styled. Until the game's look has loaded you see only the dark "Preparing the caves…" screen

## 1.14.0 — A clear farewell

- When an expedition ends you now see what happened: "You have fallen", what killed you and where, your calling, level, experience, gold and time, and your last moments. This replaces the classic engine's text-mode map, a dark screen of symbols that made little sense in 3D
- The scoreboard is one click or Enter away, and buttons that did nothing after death are gone
- Starting a new expedition fades smoothly through the loading screen instead of blinking
- The lake has a natural shore: two joined basins with a wandering edge, sandy shallows, lily pads, and clear water you can see into, instead of a dark oval that looked like a crater

## 1.13.1 — No flash on the killing blow

- Dying no longer flashes a dark screen in some browsers. On the killing blow the 3D view was given a colour filter while the death panel opened over it with a blur; in some browsers those two effects made the view blank for a moment. The hurt flash is now a warm vignette drawn over the view, and the panel darkens the game behind it without blurring it
- After death the action tray sits inside the panel instead of covering "You have been slain"
- While the game's stylesheet loads, the page paints in the game's dark colours

## 1.13.0 — A town in its country

- No more flickering on the buildings: roof trims, gable ends, window bars, wall caps, the cave mouth's pillars and steps, and the seams where grass meets the paths each sat exactly on another surface and fought it as the camera moved; every one now stands clear
- The same fix for the hero's helmet and belt buckle, the buckles, hat bands and helmets of creatures, the glowing blades, the treasure chest, the book, the elevators and the stairs
- The town no longer floats on an endless field of giant stone tiles in a lake: it stands in a rolling meadow that rises into wooded hills and a mountain ridge, with a lake in a hollow, a road from the north gate, boulders, reeds and, on the far horizon, a smoking volcano
- The town wall has battlements, round corner towers with slate roofs and a gated north entrance
- The lawn has tufts of long grass and patches of wildflowers
- The title screen and the website's 3D town use the same country
- All of it keeps 60 frames a second: the forest and meadow are drawn in pieces the camera can skip, and on high-density screens Cinematic smooths edges with the extra resolution instead of heavier anti-aliasing

## 1.12.0 — A soundtrack for the caves

- An orchestral soundtrack, synthesized live in the game, so it works offline and adds nothing to the download: strings, a wordless choir, harp, celesta, flute, English horn, horns, timpani and taiko in a hall reverb
- The town has a wistful pastoral waltz; the caves have slow, mysterious music that grows slower and darker with depth; the volcano has driving strings, war drums and horn calls
- When a creature comes near, a tension layer of trembling strings and a heartbeat rises, and fades when it's gone
- Shops and panels lower the music while they're open, and an expedition's end plays a short lament
- Music has its own on/off button in the top bar, separate from sound effects; both choices are remembered, and the menu has a music volume slider
- Moving the mouse over the home page's 3D town no longer throws errors

## 1.11.0 — Into the dark

- The caves are darker: your lantern lights a warm pool around you and the tunnels fall away into cold gloom. Explored stone never goes fully black, and creatures at the edge of the light stay readable as dark shapes, some with eyes that glow
- The gloom is the same at every zoom and on every graphics setting, and the town stays in daylight
- The Esc ✕ on a shop or panel closes it in one click, even from an amount prompt; the action tray's Esc still steps back one prompt at a time
- After an expedition ends, Esc (key or button) starts a new one instead of doing nothing, and the misleading Return to game button is hidden
- The scoreboard no longer says the global scoreboard is unavailable; scores stay on this device
- Pressing Esc while paying taxes returns to the counter right away; the tax office no longer pops back open after you have left

## 1.10.0 — Every creature in three dimensions

- All 67 creatures are sculpted 3D models with their own shape, colors and idle life: the lemming is a plump hamster, dragons spread their wings, snakes coil, demons smolder
- Your hero is a sculpted adventurer with a look for each of the eight classes, swinging arms, a cape and a glowing belt lantern; the weapon in hand is the one you wield
- Floor loot is 3D: glass potions, sealed scrolls, faceted gems, coin heaps, rings, armor, shields and every weapon. Unidentified potions and scrolls still look alike until you learn them
- Blows throw sparks, fallen creatures release rising motes, spells burst in their own color, and creatures lunge when they attack you and flinch when struck
- Sharper everywhere: full resolution with smooth edges on every graphics setting, richer stone and a continuous town lawn. An adaptive governor trims resolution only if frames run long
- Snappier steps: the camera settles on each move in about half the time
- Windows asks for the high-performance graphics card on dual-GPU laptops
- The start screen links read About · What’s new · History · GitHub · Verify download, and stay legible over the town at any width
- Caves stay evenly lit: models get their depth from baked shading and a constant ambient light, never torches or zoom dimming

## 1.9.0 — Back to 1.3.19

- The game is the 1.3.19 build again, the version that played best; everything added in 1.3.20–1.8.4 is withdrawn
- Online rooms, multiplayer, accounts and the shared leaderboard are gone — Ularn is fully offline, and scores stay on this device
- Lemmings are as easy to hit as a kobold, and a floor never holds more than three, so they can no longer wall you in. They still breed up to that limit
- Windows downloads keep the newer release pipeline: the link always serves the last completed build with a matching checksum

## 1.3.19 — Experience panel, flat caves, north camera, door facing

- Experience progression panel beside Spells and Stats: classic Ularn titles plus current XP / XP to next level
- Dungeon lighting is constant (unlit floors, no torch/point lights, no fog dimming when zooming out)
- Camera starts facing true north on new game and load; orbit zoom/elevation preferences persist across sessions
- Corridor doors face correctly again — the door plane blocks travel along the hall
- Loot goblin, treasure-room rarity, and classic loot density unchanged

## 1.3.18 — Classic caverns, reachable stairs, remembered name

- Restored classic Ularn `eat()` cavern generation (with the proven 57×20 spine) instead of the short-lived room-corridor rewrite
- Every dungeon floor keeps reachable stairs on the walkable maze graph — no more rock-enclosed stair pockets
- Cave 1 always has a town entrance connected to the maze; doors only appear at real hall/room junctions and face the passage
- Adventurer name is remembered on this device for the next expedition
- Classic floor loot amounts unchanged

## 1.3.17 — Maze floors, portals, and rare treasure rooms

- Dungeon floors are maze-like again (rooms and corridors); doors only connect spaces — no blank halls with doors to nowhere
- Floor loot amount matches classic Ularn budgets; item *types* scale with depth
- Town portals: only one active at a time (new replaces old); using the town portal to return consumes it
- Rare **treasure rooms** (0.10%) with real room structure, more gold than items, and monsters 3 levels above the floor

## 1.3.16 — Loot goblin, shop clarity, and more maps

- DnD shop always shows proper scroll names, graphics, and catalog prices (Town Portal stays 2500g on the last page); buying or finding discovers items
- Undiscovered dungeon scrolls still share one unknown graphic
- Rare **Loot Goblin** (`?` on the minimap) flees, drops any item equally, and vanishes after 200 turns
- Slight independent boosts to special weapon find rates
- 100 more unique canned maps; 1% chance of a treasure map packed with gold and valuables
- Larger unique weapon swing models (no tiny floor icon stuck on a default blade)
- Thin spell-aim grid lines while choosing a cast direction

## 1.3.15 — What’s New on the site

- New **What’s New** page with curated version notes for players
- Changelog linked from the site nav, home, About, play welcome links, and footers
- Clearer path to the [GitHub repository](https://github.com/helloivanco/ularn3d) and [Releases](https://github.com/helloivanco/ularn3d/releases)

## 1.3.14 — Weapons, portals, and lighter meshes

- Distinct trap meshes for pits, dart traps, and express elevators
- Wielded weapons match floor loot art while swinging, with per-weapon attack sounds
- **Teleport to Town** scroll at the DnD store (2500g); reading it opens linked dungeon and town portals
- Undiscovered scrolls use shared unknown art until identified
- Browser performance: cheaper orb/ring/cone meshes and tighter Balanced GPU budgets

## 1.3.13 — Traps, relics, and Field Guide tips

- Trap art for pits, darts, and elevators
- Special-item ground hovers with classic-tone titles (Eye of Larn, Orbs, Scarab, and more)
- Short known-hazard tips for visible pits, darts, and elevators
- Field Guide sections for Hazards and Relics; quieter tips for ordinary loot
- Clearer journal lines when discovering or triggering hazards

## 1.3.12 — Site polish

- Home gallery shows a clear town vs dungeon pair
- Navbar keeps About, Play free, and Download for Windows
- Footer adds a GitHub link to this repository
- Favicon, apple-touch, and PWA icons regenerated from the brand sigil

## 1.3.11 — Balance and clarity

- Sonic spear statue crumble chance raised (~60%)
- Undiscovered potions share unknown bottle art until learned
- Giant centipede / ant strength drain is a 20% roll
- Brass lamp spawn chance slightly increased
- Minimap stairs: red down, green up
- Self-cast spell buffs refresh instead of stacking; potions and scrolls still accumulate
- Town buildings keep a clear empty ring so landmarks never overlap

## 1.3.10 — Readable Balanced caves

- Balanced quality raises ambient light and eases fog so floors stay readable without torch point lights
- Bloom is never allocated in Balanced; Cinematic builds a lighter pass only when chosen
- Marketing home preview always runs Balanced so a leftover Cinematic setting cannot lag the hero

## 1.3.9 — Interactive hero and About history

- Restored the interactive Three.js town preview on the marketing home
- Larn / Ultra-Larn creator history moved into About; legacy `/credits` URLs redirect there
- Gallery screenshots refreshed

## 1.3.8 — Marketing redesign

- Multi-page site: home, play, About field guide, and creator history
- New cave/gem brand sigil for favicon and PWA icons
- SEO metadata, sitemap, and structured data for public pages

## Earlier 1.3.x highlights

- **1.3.7 / 1.3.6** — Faster Balanced dungeon walking (fewer rebuilds, cheaper shadows and materials)
- **1.3.5** — Town plaza walls stay solid when walking past; dungeon cutaway only lowers the camera–hero column
- **1.3.4** — Expedition journal keeps the full action history and scrolls
- **1.3.3** — Scrolls of Enchant Armor always target worn armor when armor is equipped
- **1.3.2** — Dungeon floors are **57×20**; symbol map shows the whole floor
- **1.3.1** — Remaining / max spells shown above the adventurer stats
