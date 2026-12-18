# Dear Diana

Dark low-poly isometric action RPG (Diablo 2 POV). Warrior class.
Stack mirrors the church app: React 19 + TypeScript + Vite + Tailwind shell,
Three.js for the 3D world, Capacitor wraps it for iOS/Android later.

- **Act 1 — Dark Forest:** sickly dark-green foggy forest, same grim style.
- **Act 2 — The Crypt:** grey stone, torches, undead.

## House rules

1. **Reuse models from the library.** Every model lives in `src/models/`
   (characters / equipment / props) and is exported through the barrel
   `src/models/index.ts`. Never build a duplicate model inside an act or
   the engine — if it doesn't exist in the library, add it there first.
2. **No single-character variables.** Same as the church app.
3. **All UI copy in `src/ui/translations.ts`.** No hard-coded strings in
   components.
4. **Data-driven items.** Equipment is defined in `src/data/items.ts`
   (id, name, slot, stats, model key). Adding an item = one model function
   in `src/models/equipment/` + one data entry. No engine changes.
5. **Performance light.** Low triangle counts, flat shading, untextured
   shared materials (`src/models/materials.ts`), few lights, capped pixel
   ratio, fog hides draw distance. If a model needs a new material color,
   add it to the shared palette — don't create one-off materials.

## Style guide

Dark and grim everywhere, one style for both acts:

- Low-poly, flat-shaded, sharp angular shapes, realistic proportions.
  **Not cartoony** — no chibi proportions, no bright saturated colors.
- Palette: desaturated greys and browns; Act 1 shifts to sickly dark
  greens, Act 2 to cold stone grey. Warm torchlight is the only warm accent.
- Heavy fog, short view distance, moody low light.
- Shared palette lives in `src/models/materials.ts` (`PALETTE`).

## How to add a model

1. Create the model function in the right folder under `src/models/`
   (e.g. `src/models/props/props.ts` or a new file in `equipment/`).
   Use the helpers in `src/models/helpers.ts` and shared materials.
2. Export it from `src/models/index.ts`.
3. Equipment also needs: a registry entry in
   `src/models/equipment/registry.ts` and an item in `src/data/items.ts`.

## How to run

```bash
npm install --legacy-peer-deps
npm run dev        # play in the browser
npm run build      # production build into dist/
npm run typecheck  # tsc --noEmit
```

**Hero model:** Renjiro is the procedural hero v2
(`src/models/characters/hero-v2.ts`, picked as-is from the Tempgame
prototype) — no GLB or manual asset step needed. Viewer:
`screenshot.html?view=v2`. The older CC0 human rig
(`src/models/characters/cc0-base.ts`) remains in the library; its
`.glb.b64` fallback still ships for that rig.

**Google AI Studio:** import this repo from GitHub and run/publish —
no manual steps. Install is `npm install --legacy-peer-deps`, dev is
`npm run dev`, production is `npm run build` (output `dist/`). The app
opens on the main menu (Continue / New Game / Load Game / Options).

Controls in the demo scene: WASD / arrow keys move (Shift runs),
Space attacks, 1-4 trigger skills (combo / whirlwind / dash / slam).
Attacks and skills smash destructible props (barrels, crates, pots,
shrine lanterns) for gold/potions/loot. Use the HUD buttons to swap
swords, shields, helmets, armor, and cape, allocate attribute points
after level-ups, and switch Act 1 / Act 2 palettes.

## Act 1 systems

Full design: `docs/act1-design.md` — 8-zone route, 5 gate mini-bosses,
Elderroot final boss, 3 puzzle-unlocked secret bosses, destructibles,
leveling (6 attribute points per level: STR/DEX/VIT/SPI), rarity loot
with legendaries. Data: `src/data/zones.ts`, `bosses.ts`,
`attributes.ts`, `loot.ts`. Engine hooks: `gainXp`,
`allocateAttribute`, `rollBossLoot`, `defeatBoss`, `equipRolledItem`.

## Capacitor (later)

`capacitor.config.ts` is ready. When it's time for native builds:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
npx cap add ios
npx cap add android
npm run build && npx cap sync
```

**Landscape only.** The web manifest requests landscape and portrait
phones get a rotate-device overlay. Native lock steps (iOS Info.plist
landscape orientations, Android `android:screenOrientation="landscape"`)
are spelled out in `capacitor.config.ts` — apply them when the native
folders are created. Camera framing is tuned for landscape aspect.


## Combat demo controls
- Move WASD/arrows, tap Space/click = light combo, HOLD = charged heavy
- 1-4 skills, E execute staggered enemy, Q potion, M mute
- F/G spawn enemy packs, 5-0 boss arenas (Kiba/Goro/Daigo/Hina/Gantetsu/Elderroot)
- Deep links: `?boss=captain-kiba`, `?pack=wolves`
- Systems: common enemy AI + poise/stagger, data-driven boss movesets,
  finishers/executions, living towns + side quests (data), procedural
  WebAudio SFX/ambient/adaptive music. See docs/act1-design.md.

## Act 1 playable slice (built 2026-12-17)

Emberfall Village -> Old Bridge -> Kiba, one connected world
(`src/acts/act1-forest/slice.ts` layout/geometry, shared village
models in `src/models/props/village.ts`). Talk to Elder Matsu
(heal/story), buy from Toma the Merchant (potions/helmet, prices via
the consequence store), accept Genji's side quest, fight two wolf/oni
packs on the road, cross the bridge (river only crosses there), and
face Kiba in the arena past the second torii — intro card, HP + poise
bars, phases, finisher. Objective banner + minimap guide the route.
Controls: WASD/arrows or virtual joystick, tap ATK/Space/click =
light combo, hold = charged heavy, E talk/execute, Q potion, Gear
button for equipment. Deep links for testing/screenshots:
`?slice=village|bridge|kiba`. Screenshots:
`~/workspace/game-screenshots/act1-slice-{village,bridge,kiba}.png`.
