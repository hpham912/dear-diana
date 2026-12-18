# Dear Diana — Act 1 Design: The Corrupted Valley

Dark low-poly isometric ARPG (Diablo 2 / Path of Exile structure).
Samurai × European warrior, dark grim deep-green Japanese valley.
Data lives in `src/data/zones.ts`, `src/data/bosses.ts`,
`src/data/attributes.ts`, `src/data/loot.ts` — this doc is the design
those files implement. Numbers here match the code.

## Route structure

Connected zones in sequence, like Diablo/PoE acts. **5 mini-bosses gate
progress**: you cannot reach the next part of Act 1 until the gate boss
dies. Then the Act 1 final boss. 3 secret areas branch off the route;
each hides a puzzle that unlocks a secret boss with better loot.
Waypoints at the village, bamboo thicket, watchtower, and bramble gate
(fast travel back to Emberfall Village).

```
Emberfall Village (hub, waypoint)
  └─ Village Outskirts & Old Bridge ── MINI 1: Kiba ──┐
       └─ Bamboo Thicket (waypoint)                   │
            ├─ (secret) Moonlit Bamboo Clearing       │
            └─ Drowned Rice Terraces ── MINI 2: Goro ─┤
                 ├─ (secret) Sunken Bell Shrine       │
                 └─ Watchtower of the Ashigaru (waypoint)
                      └─ MINI 3: Captain Daigo ───────┤
                           └─ Shrine of Fallen Lanterns
                                └─ MINI 4: Hina ──────┤
                                     └─ The Bramble Gate (waypoint)
                                          └─ MINI 5: Gantetsu ─┐
                                               └─ Corrupted Grove
                                                    └─ FINAL: Elderroot
  (secret, under village) Root Cellar ── Widow of the Cellar
```

## Zones

| # | Zone | Monster lvl | Enemies | Gate |
|---|------|------------|---------|------|
| 1 | Emberfall Village (hub) | 1 | — (safe) | — |
| 2 | Village Outskirts & Old Bridge | 2 | Gaunt Wolf, Oni Imp | **Kiba** |
| 3 | Bamboo Thicket | 4 | Oni Imp, Hooded Bandit, Gaunt Wolf | — |
| 4 | Drowned Rice Terraces | 5 | Drowned Farmer, Oni Imp, Marsh Spitter | **Goro** |
| 5 | Watchtower of the Ashigaru | 7 | Deserter Ashigaru, Bandit, Tower Archer | **Daigo** |
| 6 | Shrine of Fallen Lanterns | 8 | Lantern Wisp, Shrine Acolyte, Drowned Farmer | **Hina** |
| 7 | The Bramble Gate | 10 | Oni Brute, Oni Imp, Thorn Hound | **Gantetsu** |
| 8 | The Corrupted Grove (arena) | 12 | Root Spawn, Thorn Hound | **Elderroot (final)** |

Zone themes: village at dusk (torii, stone lanterns, thatched roofs) →
muddy fields and a mossy stone bridge → deep-green bamboo tunnel with
glowing mushrooms → flooded mirror terraces and rotting waterwheels →
leaning watchtower on a pine ridge (European stone footings) → toppled
stone lanterns and talisman papers → black thorn wall with oni totems →
ancient cedars, glowing green cracks, roots like veins.

## The 5 mini-bosses (gates)

### 1. Kiba, Alpha of the Hollow Fang — Old Bridge (lvl 3, 650 HP)
- **Pack Howl:** calls 2 gaunt wolves.
- **Bridge Charge** (65% HP): telegraphed straight-line charge; sidestep/dash.
- **Cornered Frenzy** (30% HP): faster bites, no more howls.
- Gate reward: the bridge opens. Loot: 2–3 items, first guaranteed
  rare+, 5% legendary chance, 120–260 gold, potion.

### 2. Goro, the Drowned Bellkeeper — Drowned Terraces (lvl 6, 1,250 HP)
- **Bell Toll:** expanding shockwave ring from his drowned bell.
- **Raise the Drowned** (70% HP): summons drowned farmers.
- **Floodgate** (40% HP): arena flood patches slow movement.
- Gate reward: sluice opens, terraces drain. Legendary pool:
  Bellwarden Kabuto / Aegis of the White Stag / Rootfang (8%).

### 3. Captain Daigo, the Deserter — Watchtower (lvl 8, 1,700 HP)
- **Spear Phalanx:** two ashigaru bodyguards he buffs while they live.
- **Tower Volley** (60% HP): retreats, archer volleys on marked circles.
- **Last Toll** (25% HP): parries frontal basic attacks — use skills.
- Gate reward: the pass key. Legendary pool: Oath of the Fallen
  Lantern / Grovewarden Plate / Bellwarden Kabuto (10%).

### 4. Hina, the Lantern Witch — Shrine of Fallen Lanterns (lvl 9, 1,950 HP)
- **Stolen Flames:** drains lit shrine lanterns to heal — **break the
  lanterns (destructibles) to starve her.** Teaches destructible play.
- **Wisp Lanterns** (75% HP): bursting wisps drift at the hero.
- **Darkness** (35% HP): fog closes in; her eyes are the tell.
- Gate reward: shrine seal breaks. Legendary pool: Oath of the Fallen
  Lantern / Widow's Veil / Rootfang (12%).

### 5. Gantetsu, Oni Chief of the Bramble Gate (lvl 11, 2,600 HP)
- **Club Sweep:** huge telegraphed arcs; safe spot is behind him.
- **Thorn Cages** (70% HP): rooting cages — break out or dash.
- **Chief's Rage** (30% HP): ember club, sweeps leave burning ground.
- Gate reward: bramble gate burns open. Legendary pool: Grovewarden
  Plate / Rootfang / Aegis of the White Stag (15%).

## Final boss — Elderroot, Heart of Rot (lvl 13, 4,200 HP)

The valley's guardian spirit, rotted from inside. Arena: the Corrupted
Grove. Model: `createElderroot()` in `src/models/characters/bosses.ts`.

- **Root Spears:** roots erupt under marked circles.
- **Spawn the Rot** (75% HP): root spawn + thorn hound waves.
- **Heart Exposed** (50% HP): bark splits, glowing heart takes double
  damage, root spears twice as fast.
- **Last Bloom** (15% HP): spore bursts + final barrage.
- Reward: Act 1 complete, tomb below opens (Act 2). Loot: 4–5 items,
  guaranteed rare+, **60% legendary** (Rootfang / Grovewarden Plate /
  Oath of the Fallen Lantern), 500–900 gold.

## Secret bosses (puzzle-unlocked, better loot)

Optional. All: 3–4 items, guaranteed rare+, **35–40% legendary chance**
with a focused pool, 250–500 gold.

1. **The Bell Warden** (Sunken Bell Shrine, off Drowned Terraces, lvl 8,
   1,800 HP). *Puzzle:* ring the three shrine bells in the order carved
   on the drowned torii (small, large, medium); wrong order spawns wisps
   and resets. *Mechanics:* tolling armor (immune while bells ring —
   break poise with heavy skills), triple drowning peal shockwaves.
   Pool: Bellwarden Kabuto / Oath of the Fallen Lantern.
2. **White Stag Revenant** (Moonlit Bamboo Clearing, off Bamboo
   Thicket, lvl 7, 1,500 HP). *Puzzle:* light all four stone lanterns
   (attack to ignite) before the first flame dies (20s each).
   *Mechanics:* vanishing moonlit charges, falling moon-shards.
   Pool: Aegis of the White Stag / Widow's Veil.
3. **Widow of the Cellar** (Root Cellar, under Emberfall Village, lvl 6,
   1,350 HP). *Puzzle:* break the three web-sealed sake barrels
   (destructibles); the third crash wakes her. *Mechanics:* web snares,
   egg sacs that hatch unless broken, ceiling drops.
   Pool: Widow's Veil / Rootfang.

## Destructible props

Diablo-style: basic attacks and all 4 skills smash props in radius in
front of the hero. They burst into physics shards and roll the
`destructible` loot table (mostly gold, 12% potion, occasionally an
item). Models: `src/models/props/destructibles.ts`; engine spawns a
cluster per act and handles breaking/drops.

| Prop | HP | Where | Notes |
|------|----|-------|-------|
| Barrel | 10 | everywhere | sake/water barrels, iron bands |
| Crate | 14 | village, tower, gate | framed, diagonal brace |
| Pot | 6 | everywhere | emerald-glazed shrine pots |
| Shrine lantern | 22 | shrine, thicket, gate | lit windows; breaking starves Hina, igniting solves the Stag puzzle |

Boss fights reuse destructibles as mechanics (Hina's lanterns,
Gantetsu's cages, Widow's egg sacs/barrels) — one system, many uses.

## Leveling & attributes

- XP from kills (trash ~14–24, normal ~24–56 by zone, elite 70,
  mini-boss 420–920, secret 680–800, final 1,400).
- Curve: `xpToNext = round(80 × level^1.55)`, cap 30. Act 1 main route
  lands the hero around **level 12**; secrets push toward 13–14.
- **Every level-up grants 6 attribute points** to allocate freely.
  Free respec at the village shrine.

| Attribute | Per point |
|-----------|-----------|
| Strength | +2% weapon damage, +0.4 flat damage |
| Dexterity | +0.5% crit chance, +0.6% move speed, +0.4% attack speed |
| Vitality | +8 max HP, +0.15 HP/s regen |
| Spirit | +2.5% skill damage, −0.8% skill cooldowns (cap −30%) |

Base attributes 10 each; scaling counts points above base. Derived
stats (`deriveStats`) combine attributes + equipped gear + affixes:
max HP, base damage, skill multiplier, crit (5% base, ×1.6), move/
attack speed, cooldown multiplier, defense, block, life on hit, ember
damage. HUD shows level, XP bar, unspent points with +STR/+DEX/+VIT/
+SPI buttons, gold, potions, loot count, last drop.

Example builds: Strength/Vitality bruiser (slam), Dexterity crit
katana (dash), Spirit skill-spammer (whirlwind/slam cooldowns).

## Loot & rarity

White → blue → yellow → orange. Affix counts: common 0, magic 1–2,
rare 3–4 (named, e.g. "Grimfang Katana"), legendary 2–3 + a fixed
special effect. Base stats scale with rarity (×1 / 1.15 / 1.35 / 1.6)
and item level (+6%/level; affixes +8%/level).

Affix pool: +STR/DEX/VIT/SPI, +max HP, +crit, +move speed, +ember
damage, +skill damage, −cooldowns, life on hit, +defense, +block —
slot-restricted where it makes sense (life on hit only on weapons…).

| Source | Items | Rarity | Legendary | Gold | Potion |
|--------|-------|--------|-----------|------|--------|
| Trash | 0–1 | 70/26/4/0 | — | 2–14 | 6% |
| Elite | 1–2 | 25/50/25/0 | 1% | 25–70 | 35% |
| Destructible | 0–1 | 80/18/2/0 | — | 1–10 | 12% |
| Mini-boss | 2–3 | first guaranteed rare+ | 5–15% (per boss) | 120–260 | 100% |
| Secret boss | 3–4 | guaranteed rare+ | 35–40% focused pool | 250–500 | 100% |
| Final boss | 4–5 | guaranteed rare+ | 60% | 500–900 | 100% |

### Legendaries (fixed items, special effects)

| Item | Slot | Effect |
|------|------|--------|
| Rootfang, Blade of the Grove | katana | Whirlwind leaves burning roots |
| Oath of the Fallen Lantern | sword | Ember Slam echoes a second slam |
| Grovewarden Plate | armor | Standing still roots you: +40% defense |
| Bellwarden Kabuto | helmet | Dash Strike ends with a stunning chime |
| Aegis of the White Stag | shield | Blocking restores 3% max HP |
| Widow's Veil | cape | Kills may spawn a friendly spiderling |

Each has its own model (registry keys `katana-rootfang`,
`sword-lantern-oath`, `armor-grovewarden`, `helmet-bellwarden`,
`shield-stag`, `cape-widow`) and equips through the same attach-point
flow. Rolled items keep uid/name/rarity/affixes; `gearTotalsFromItems`
feeds derived stats.

## Engine APIs (implemented)

- `gainXp(amount)` → levels/points granted; `allocateAttribute(id)`.
- `rollBossLoot(bossId)` → drop rolled + collected (gold/potions/items).
- `defeatBoss(bossId)` → boss XP + loot + route progress recorded.
- `equipRolledItem(uid)`, `getInventory()`, `getRouteProgress()`,
  `getDerivedStats()`, `getStateSnapshot()` + `onStateChange` callback.
- Basic attack (Space) and skills 1–4 damage destructibles in radius;
  breaks roll loot, spawn a drop marker, update HUD.
- Skill cooldowns scale with Spirit; move speed scales with Dexterity.

## Built status (2026-12-17, full Act 1)

- All 10 route zones + 3 secret zones in one connected northbound
  world (`src/acts/act1-forest/act1-world.ts`), packs/bosses stream
  in by distance, gates open when their captain dies, waypoints
  travel village <-> discovered, secret puzzles playable (bell
  order small/large/medium, 4 lanterns in 20s, 3 web barrels).
- All zone enemy types + captains + Mother of Fangs + 3 secret
  bosses have data, movesets, models, finishers. Elderroot ending
  gives the Act 2 tomb hook. Random events roll on first zone
  entry; village NPCs/quests/vendors interactable; objective +
  zone name in pause menu. Deep link: `?zone=<zone-id>`.
- Still gaps: legendary special-effect gameplay hooks are
  data/text; town NPC routines/quest lines beyond accept-stage
  are data-driven but not fully staged in-world; balance/feel
  needs phone playtest (2-3h pacing is design math, not measured).

---

## 8. Act 1 sizing — 2–3 hours of content

First run target **~2h50m** including bosses, secrets, and deaths; a geared
replay run is ~90 minutes. Zones are real areas, not corridors: each main
zone is 60–84 m across with 8–12 enemy packs (3–6 enemies per pack),
destructible clusters, 1–2 random-event slots, and a secret or puzzle branch
off the main path. Data lives in `src/data/zones.ts`
(`estimatedMinutesFirstRun`, `worldSizeMeters`, `enemyPackCount`,
`randomEventSlots`) so the minimap bounds and event roller read the same numbers.

| # | Zone | Size (m) | Packs | Events | First run |
|---|---|---|---|---|---|
| 1 | Emberfall Village (hub) | 44×44 | 0 | 1 | 10 min |
| 2 | Village Outskirts & Old Bridge — **Kiba** | 72×52 | 8 | 2 | 18 min |
| 3 | Bamboo Thicket | 84×64 | 12 | 2 | 22 min |
| 4 | The Howling Hollow (wolf den) | 64×52 | 10 | 2 | 18 min |
| 5 | Drowned Rice Terraces & Abandoned Hamlet — **Goro** | 80×60 | 12 | 2 | 22 min |
| 6 | Watchtower of the Ashigaru — **Daigo** | 64×56 | 10 | 1 | 18 min |
| 7 | Shrine of Fallen Lanterns — **Hina** | 68×56 | 10 | 2 | 18 min |
| 8 | The Bramble Gate — **Gantetsu** | 60×48 | 8 | 1 | 15 min |
| 9 | The Corrupted Grove | 76×64 | 12 | 1 | 18 min |
| 10 | Heart of the Grove — **Elderroot** | 44×44 | 2 | 0 | 10 min |
| | **Main route total** | | **84 packs** | **13 slots** | **~2h49m** |
| S | 3 secret zones (bell shrine / moonlit clearing / root cellar) | 32–36 | 4 each | — | +8 min each |

XP pacing matches the size: ~84 packs + 6 bosses + events lands the hero at
level ~12 at Elderroot, which is what the boss table assumes.

## 9. Story — a father searching for his daughter

**The father: Renjiro** — Japanese mother, European father. **Backstory
(locked):** he was **the best warrior of the force/army** — a legendary
blade other soldiers prayed to stand beside. He **left the army**, laid
his sword down, **married**, and **settled in the mountain village of
Emberfall** to raise Diana in peace. That is why he starts in worn,
rusty, lowest-tier gear: the legend is buried with the sword. Veterans
and older villagers recognize him and reference his past in dialogue
(Elder Matsu, blacksmith Genji who served with his unit, innkeeper
Sayo repeating old soldiers' stories); younger enemies learn it the
hard way. The intro cinematic shows it as flash scenes: legendary
warrior → lays sword down → wedding/mountain home → Diana → Diana
captured (captains/wolves drag her, reaching back calling "Father!",
lanterns burn green) → wife in coma (bed inside the house, Matsu
tending, Renjiro kneeling holding her hand, her spirit faint beside
the bed) → Renjiro digs up the sword and walks out the torii into fog,
DEAR DIANA title, gameplay. Wife narration subtitles EN/VI, skippable. **The wife — alive, in a coma:** the night Diana was
taken, Renjiro's wife tried to hold the door against the dead and fell
into a sleep no healer can break. Her body lies in Emberfall Village,
tended by Elder Matsu; her **spirit is trapped beyond the Spirit Gate**,
and she is the game's **narrator** — she watches husband and daughter
from the other side of the lantern light and tells the story at act
openings, boss intros, and endings. **The daughter: Diana, 9** — half her father's stubbornness,
a red ribbon she refuses to take out of her hair, and **spirit-sight**: she
sees and speaks to the dead, a gift the village whispered about and Renjiro
tried to keep quiet. The **Pale Warlord** — the final boss waiting in Act 5,
a conqueror who died a century ago and refuses to stay dead — needs a living
spirit-seer to open the **Spirit Gate** and return to the living world. Diana
is kept alive for the ritual, carried act by act toward the Gate — and the
Warlord's cruelest weapon is the truth: *"Open the Gate, and your mother
wakes up."* Diana is not only a prisoner; she is a daughter being tempted
to say yes. If the Gate opens wrong, the Warlord returns and her mother's
spirit is lost; if Renjiro brings Diana home and closes the Gate true, his
wife wakes in Emberfall Village and the family is whole again. Her power
**leaks along the route**: frightened, untrained, she calls to the dead
without meaning to, and the spirits answering her corrupt every zone she
passes through. That corruption is the trail Renjiro follows — every boss is
the Pale Warlord's lieutenant, servant, or a creature twisted by Diana's
leaking power, and each one knows a piece of where she was taken.

### Act 1 story beats

- **Opening (intro cinematic, skippable):** backstory flash scenes above, then Renjiro in Emberfall Village.
  The hearth is cold, Diana's red ribbon on the floor, wolf tracks that
  walk like men — and his wife lying unresponsive in Elder Matsu's care,
  breathing but unreachable, her spirit trapped beyond the Gate. The elder
  says the forest "went wrong" the night Diana vanished: wolves bold,
  bells ringing underwater, lanterns going out one by one. The wife's
  narration opens the game: she can see them both, and cannot reach
  either.
- **Village:** No one saw a kidnapper. They saw the corruption arrive.
  Renjiro can visit his wife between acts — the hub's emotional anchor;
  Elder Matsu tends her and reports small changes (a finger moved, she
  whispered Diana's name) as the journey progresses. The elder begs
  Renjiro to clear the bridge road first — if the village
  can't trade, it starves before winter. (Tutorial + hub unlock.)
- **Kiba (bridge):** The alpha wolf wears a collar of black iron no wolf
  forged. Killing it, Renjiro finds a torn scrap of red ribbon in its teeth —
  Diana was carried this way, alive, days ago.
- **Bamboo Thicket / Howling Hollow:** The pack den holds dragged-in human
  things — armor, a child's wooden practice sword, not Diana's. The trail
  goes cold; the corruption does not. Something is *herding* the valley's
  beasts.
- **Goro (terraces):** The drowned bellkeeper was the village's own priest.
  Dying (again), he gasps that he rang the bell for "the Pale Warlord" who
  walked through the flood without getting wet — and the Pale Warlord carried
  a sleeping child.
- **Daigo (watchtower):** The deserter captain took coin from a messenger
  with no face to close the road the night Diana vanished. He doesn't know
  the Pale Warlord's name. He knows the coin was minted with a door on it.
- **Hina (shrine):** The lantern witch was the shrine keeper who blessed
  Diana as a baby. Corrupted, she taunts Renjiro with Diana's voice from the
  dark. Beaten, lucid for a moment, she says the Pale Warlord is "collecting
  keys" — and Diana is the key that speaks to the dead.
- **Gantetsu (bramble gate):** The oni chief guards the grove road because
  the Pale Warlord promised him the valley when the Gate opens. He respects
  only strength; the fight is a toll, not a mystery.
- **Elderroot (final):** The ancient treant was the valley's guardian.
  The Pale Warlord's power rotted it from the heart. In its roots Renjiro finds
  Diana's ribbon whole — she was held here, then moved on. Dying, Elderroot
  speaks with its last clean voice: *"He takes her below, where the dead
  samurai keep the Gate. The crypt, Renjiro. Hurry."* → **Act 2 hook.**
- **Emotional thread in events:** the lost-child event is written to hit
  Renjiro hard — every lost child is Diana for one heartbeat. Possessed
  villagers speak with dead voices Diana would have heard clearly; shrine
  offerings are where Renjiro prays the dead will tell him where she is;
  the dying warrior's last request is what Renjiro fears leaving behind. The dying
  warrior asking him to deliver a katana to a son mirrors what Renjiro fears
  becoming. Rescuing the bear cub / puppy is the one small thing he *can*
  save today.

### The 5-act storyline — one connected journey

Every act ends with a hook into the next; Diana is carried one act further
each time, and her leaking spirit-sight corrupts each region before Renjiro
arrives. The trail is always the same: dead things that should not be
walking, walking toward her.

- **Act 1 — The Corrupted Valley (dark green village/forest).** Lieutenant:
  **Elderroot, Lieutenant V**, the rotted guardian treant. Diana clue: her
  ribbon in the roots; Elderroot's dying words — *"He takes her below,
  where the dead samurai keep the Gate."* **Hook → Act 2:** the tomb door
  under the grove stands open, breathing cold air.
- **Act 2 — The Tomb of the First Seal (ancient Japanese crypt).**
  Lieutenant: **the Undead Samurai Warlord, Lieutenant IV**, who sold his
  soul to guard the Spirit Gate's first seal. Skeleton samurai, tomb traps,
  funerary events. Diana clue: her handwriting scratched on a cell wall —
  *"Papa, the dead here are kind. The tall one is not."* She was here; she
  is fighting back. **Hook → Act 3:** the Warlord's barge manifest — she was
  shipped downriver to the coast before Renjiro arrived.
- **Act 3 — The Drowned Coast (plague town + cult).** Lieutenant: **the
  Plague Abbess, Lieutenant III**, who runs a cult that worships the Pale
  Warlord as a returning god and keeps Diana's trail hidden in quarantine
  ledgers. Flooded streets, bell-ringers, corpse carts. Diana clue: the cult
  recorded a "spirit-child" who spoke to plague dead and calmed them — they
  tried to keep her; the Warlord's agents took her inland. **Hook → Act 4:**
  the cult's tithe road leads to the outer fortress that guards the Gate
  approach.
- **Act 4 — The Outer Fortress (generals of the dead).** Lieutenant: **the
  Faceless Herald, Lieutenant II** — the messenger who paid Daigo — commanding
  fortress generals (the act's captains are his generals). Faces of people
  Renjiro saved or failed appear in the garrison (cross-act consequences
  come home). Diana clue: the Herald speaks her name and the ritual date —
  the Gate opens on the night of no moon, days away. **Hook → Act 5:** the
  fortress falls; beyond it, the Gate plain, and Diana's voice on the wind.
- **Act 5 — The Spirit Gate.** **The Pale Warlord** waits with Diana, kept
  alive for the ritual that returns him to the living world. Her mother's
  voice calls from beyond the Gate — real, and weaponized: open it and
  Mother wakes. She is no longer only a prisoner — the dead beyond the
  Gate have been teaching her, and part of her wants to say yes. The last
  fight is for her, and partly against what she is becoming; the ending
  turns on the whole journey (reputation, allies, mercy — the cross-act
  consequence store decides who stands with Renjiro). **Ending:** the Gate
  closes true, Diana comes home, and in Emberfall Village Renjiro's wife
  opens her eyes — the narrator's last line is spoken in the living world,
  to her family, at last.

## 10. Random events — one common system, many skins

Events are a **common reusable framework**, exactly like common components:
one template defines the shape (trigger, choice archetypes, consequence
types); variants supply the content (actors, dialogue, rewards) per act and
zone. Adding an event to a new act = adding variant rows in
`src/data/events.ts`. **No act-specific event logic exists in the engine.**

- **Templates** (`EVENT_TEMPLATES`): trigger kind (zone-enter / proximity /
  random-encounter / interact), spawn chance, cooldown in zones, minimum
  level, choice archetypes (help / ignore / exploit / fight / mercy / greed).
- **Variants** (`EVENT_VARIANTS`): act, zones, weight, repeatable or one-shot,
  actors (model keys from the shared library), dialogue, concrete choices.
- **Consequences persist** in `src/game/consequences.ts`: faction reputation
  (village, shrine keepers, deserters, merchants, spirits), NPC alive/dead/
  saved states, shop price modifiers, recruited allies, unlocked secret
  bosses, story flags — all serializable for saves. Prices read the store
  (`priceFor`), so helping a merchant genuinely makes the village cheaper.
- **Rolling:** on zone enter, each of the zone's `randomEventSlots` rolls
  against template chance, cooldown, level, act/zone eligibility, and
  one-shot completion; weighted pick among eligible variants.
- **Engine API:** `spawnEvent(templateId)`, `spawnEventVariant(variantId)`,
  `rollRandomEvent()`, `resolveEventChoice(choiceId)`, `getActiveEvent()`,
  `getConsequenceState()`. Choice resolution applies consequences, gold/XP/
  potions/loot, heal/damage, and ambush spawns, then surfaces outcome text
  in the HUD event panel.

### Variant tables (all 8 templates)

**1. Rescue Animal** — trapped animal, predators closing in. Help / ignore / kill for loot.
| Variant | Act | Skin | Payoff |
|---|---|---|---|
| Bear cub in a snare | 1 | Cub + wolf pack | Mother Bear ally, spirits rep; killing it = mother ambush |
| Village puppy in the flood | 1 | Puppy on a roof | Village rep, cheaper prices |
| Fox spirit in a spirit trap | 2 | Kitsune in the crypt | Spirit guide ally, shrine rep |

**2. Lost Person** — someone who should not be out here. Guide home / leave / rob.
| Variant | Act | Skin | Payoff |
|---|---|---|---|
| Lost child Diana (namesake — hits Renjiro hardest) | 1 | Child in the bamboo | Village rep, −10% village prices |
| Lost elder Jiro | 1 | Blind bell-ringer | Reveals bell order → unlocks Bell Warden |
| Pilgrim Sister Aoi | 2 | Pilgrim in the tomb | Shrine rep, ally |

**3. Ambush** — a party under attack; choose a side. Defend / join attackers / walk away.
| Variant | Act | Skin | Payoff |
|---|---|---|---|
| Merchant cart | 1 | Bandits vs cart | Merchant prices down (or up if you rob) |
| Pilgrim family | 1 | Wolves vs family | Village + shrine rep |
| Tax collector | 1 | Deserters vs collector | Deserter Band ally, or village rep |
| Wounded patrol | 2 | Undead vs patrol | Ally, loot |

**4. Dying Warrior** — a last request. Accept / refuse / loot the body.
| Variant | Act | Skin | Payoff |
|---|---|---|---|
| Deliver my katana to my son | 1 | Ronin at the bridge | Quest flag, village rep |
| Deliver this letter to my wife | 1 | Ashigaru in the terraces | Quest flag, shrine rep |
| Carry my ashes to the shrine | 1 | Old monk-warrior | Shrine rep, blessing |
| Avenge me | 2 | Samurai ghost in the crypt | Revenge quest flag, loot |

**5. Shrine Offering** — a roadside shrine. Offer gold / pray / steal the offerings.
| Variant | Act | Skin | Payoff |
|---|---|---|---|
| Roadside shrine | 1 | Lantern shrine | Heal + spirits rep; stealing = ambush |
| Tomb altar | 2 | Ancestor altar | Heal + shrine rep; stealing = undead ambush |

**6. Stranded Merchant** — broken transport, dangerous road. Help / rob / ignore.
| Variant | Act | Skin | Payoff |
|---|---|---|---|
| Broken-wheel peddler | 1 | Cart in the mud | Merchant rep, −15% prices |
| Tomb smuggler | 2 | Smuggler in the crypt | Loot or merchant rep |

**7. Possessed Villager** — something wearing a person. Exorcise (fight) / mercy / leave.
| Variant | Act | Skin | Payoff |
|---|---|---|---|
| Smiling farmer Den | 1 | Farmer who won't stop smiling | Village rep; mercy = he lives, flag set |
| Hollow acolyte Rin | 1 | Shrine acolyte | Shrine ally + warning about Hina |

**8. Cursed Treasure** — wealth that bites. Open / break the curse first / leave.
| Variant | Act | Skin | Payoff |
|---|---|---|---|
| Root-wrapped chest | 1 | Chest in the grove roots | Loot; greedy open = damage + ambush |
| Grave cache | 2 | Sarcophagus in the crypt | Better loot, worse curse |

## 11. Minimap — common reusable system

One minimap for every act (`src/game/minimap.ts` + `src/ui/Minimap.tsx`),
data-driven per zone (`src/data/minimap.ts`): a zone supplies bounds, exits,
and points of interest; the system does the rest. New act = new zone rows,
zero new minimap code.

- **Explored-area reveal:** per-zone grid (1 m cells), hero reveals a 7 m
  radius as he moves; explored state persists per zone for the session
  (serializable for saves). Unexplored = dark fog, explored = deep green.
- **Hero arrow:** rotated to facing, always visible.
- **Markers:** enemy (red), elite (orange), boss (large red diamond),
  event (gold), ally (green), loot (pale gold), destructible (brown),
  waypoint (cyan), exit (amber diamond). Enemy/event/loot/ally/destructible
  markers show only in explored area; boss/exit/waypoint always show.
- **Zone exits:** north exit shows its gate boss; dimmed while that
  mini-boss lives, bright once the gate is open. Secret exits (root cellar,
  moonlit clearing, bell shrine) appear only once discovered.
- **Engine feed:** throttled `onMinimapUpdate` snapshot (~8/sec) with hero
  position/facing, explored grid, destructibles, active event, defeated
  bosses; external systems (enemy AI later) push markers via
  `setMinimapMarkers`.

## 12. Cross-act consequences — choices travel

The consequence store (`src/game/consequences.ts`) is **global save data**:
it is never reset between acts. Reputation, NPC alive/dead, price modifiers,
allies, secret-boss unlocks, and flags carry the whole journey, and the
common event framework reads/writes the same store in every act. Scripted
payoffs are data rows (`CROSS_ACT_PAYOFFS` in `src/data/events.ts`): each
names the persistent condition that arms it and the act where it fires;
`pendingCrossActPayoffs(state, act)` returns what is due on act entry, and
firing marks it once-only. Examples already wired:

| Choice (early act) | Payoff (later act) |
|---|---|
| Freed the bear cub (Act 1) | Mother Bear joins a cult ambush fight (Act 3) |
| Defended the merchant cart (Act 1) | Merchant runs a shop in every act hub, prices stay low |
| Merchant died (Act 1) | Word travels — merchant prices up in every act |
| Delivered/stole Gen's katana (Act 1) | Gen's son, now ronin: secret-boss duel or ally trial (Act 3) |
| Honored the roadside shrine (Act 1) | Blessing opens a fortress side passage (Act 4) |
| Robbed the shrine (Act 1) | Guardian spirit hunts you as recurring elite (Act 2) |
| Spared the ronin (Act 1) | Rematch as a general's champion; yields gate key (Act 4) |
| Sided with deserters vs tax collector (Act 1) | Deserter band opens a postern gate (Act 4) |

## 13. Boss ranks — the Pale Warlord's hierarchy

Every boss holds a rank and reports to the rank above. **Intro cards show
name + rank + title** (`bossIntroCard` in `src/data/bosses.ts`), so the
player always knows whose servant they are killing. **Killing captains
weakens their lieutenant**: each captain's death removes one arena buff
(`lieutenantBuffsRemaining`), so clearing the route literally disarms the
act boss.

```
                 THE PALE WARLORD (Act 5)
                          |
   Lt I (Act 5 gate)  Lt II Herald (Act 4)  Lt III Abbess (Act 3)
   Lt IV Undead Warlord (Act 2)   Lt V Elderroot (Act 1)
                          |
              Captains (mini-bosses, 5 per act)
        Secret bosses: Rogue (deserter) / Hidden (unreported rank)
```

### Act 1 hierarchy

| Boss | Rank | Serves | Death removes from Elderroot |
|---|---|---|---|
| Elderroot | Lieutenant V — Warden of the Valley | Pale Warlord | — (act final) |
| Kiba | Captain of the Hollow Fang | Elderroot | Pack Howl adds in the grove |
| Goro | Captain of the Drowned Bell | Elderroot | Flood patches in the arena |
| Daigo | Captain of the Pass Toll | Elderroot | Archer volleys from the roots |
| Hina | Captain of the Fallen Lanterns | Elderroot | Darkness-phase lantern drain |
| Gantetsu | Captain of the Bramble Gate | Elderroot | Thorn cages |
| Bell Warden | Hidden Rank — Keeper of the Sunken Bell | no one (unreported) | — |
| White Stag Revenant | Rogue — Deserter of the Spirit Court | no one | — |
| Widow of the Cellar | Rogue — Unranked, Unreported | no one | — |

Each captain knows the rank above exists and fears it: Kiba's iron collar,
Goro's bell rung for a master, Daigo's coin stamped with a door, Hina's
taunts in Diana's voice, Gantetsu's promised valley. Secret bosses are
outside the chain — rogues who deserted the Warlord's service or hidden
ranks even he has not catalogued — which is why their loot is better and
their fights are optional.

### Other acts (outline)

- **Act 2:** Lieutenant IV, the Undead Samurai Warlord; captains are his
  tomb generals (gate captains of each seal chamber); secret bosses are
  rogue grave-robber spirits and a hidden rank buried with the first seal.
- **Act 3:** Lieutenant III, the Plague Abbess; captains are cult
  bell-ringers, quarantine wardens, and the corpse-cart master; secret
  bosses are a rogue plague doctor and the hidden Drowned Saint.
- **Act 4:** Lieutenant II, the Faceless Herald; captains are the fortress
  generals (one per wall); secret bosses are deserter generals and a hidden
  rank wearing Renjiro's own face.
- **Act 5:** Lieutenant I, the Gatekeeper, last servant before the Pale
  Warlord himself; captains are ritual wardens; one hidden-rank secret boss
  guards the true ending.

## Combat systems (built 2026-12-17)

Common, data-driven, reusable across acts — acts add data, not systems.

- **Enemy AI** (`src/game/ai.ts`, pure logic): idle/aggro/chase/windup/
  attack/recover/stagger/dead; pack aggro sharing, separation steering,
  surround ring slots, strafe, leash+heal reset. Telegraphs lock their
  target position at windup start — a telegraph never lies, dodge works.
- **Move vocabulary** (`src/data/enemies.ts`): melee-arc, charge,
  aoe-slam, projectile, volley, summon, beam, teleport, cage, root-line,
  spore-cloud, spin, armor, howl. Every enemy/boss move is data:
  telegraph time/shape, damage, cooldown, range, weight, phase gate,
  punish window after big moves.
- **Tap/hold hero attacks** (`src/data/attacks.ts`): tap = 3-hit light
  combo (chip vs armor); hold = charged heavy (0.85s full, ×1.7–3.2 dmg,
  guard-breaks armor, big stagger/knockback, slower recovery). Charge
  glow ring + overhead pose + tremble.
- **Poise for ALL enemies**: trash 30–85 (2–4 lights flinch, heavy
  launches), elites ×2.6, bosses 300–520. Crossing threshold interrupts
  the current move, kneel/recoil, ×1.5 punish damage, then brief
  immunity so nothing chain-locks. Amber poise bar under boss HP.
- **Boss movesets** (`src/data/boss-moves.ts`): Kiba pounce/dash-bites/
  howl-summon/enrage; Goro shockwave slam/belly charge/rock throw/spin;
  Daigo dual-slash/smoke reposition/crossbow volley/dirty kick; Hina
  drain beam/spirit bolts/lantern teleport/summon; Gantetsu thorn cage/
  root lines/vine whip/armor phase; Elderroot root slam/spore clouds/
  summons + lieutenant buffs stripped per captain killed.
- **Finishers** (`src/data/finishers.ts`): unique per boss at HP
  threshold — slow-mo, camera push, signature pose (throat slash, belly
  split, disarm+execute, lantern shatter, burn bramble, heart pierce).
- **Executions**: staggered or ≤25% HP enemy in range → prompt (E),
  fast kill, ×1.5 XP, bonus loot chance, 0.8s invulnerability.
- Demo keys: F/G packs, 5–0 boss arenas, E execute, Q potion, R respawn,
  M mute; deep links `?boss=<id>`, `?pack=wolves|mixed|oni|bandits`.

## Living towns + side quests (data: `src/data/towns.ts`, `quests.ts`)

One hub per act: Emberfall Village, Lantern Rest, Saltmere, The Ashen
Camp, Gatewatch. NPCs have services (blacksmith/shop/healer/inn/quest),
routines (hourly schedule: forge/market/shrine/home — `npcLocationAtHour`),
vendor stock gated by consequence flags, reputation tiers that change
greetings and prices. Side quest LINES are multi-step story arcs with
choices — blacksmith's apprentice, haunted cellar, feuding families,
deserter in hiding, unmarked grave, medium's brother, plague cure,
captain's brother, lantern vigil. No fetch quests. Rewards: gear,
techniques, allies, reputation, flags, secret-boss unlocks. Quest state
lives in the consequence store and serializes with the save.

## Audio (`src/data/audio.ts`, `src/game/audio.ts`)

All procedural WebAudio — zero asset files, phone-light. 27 synth SFX
(sword light/heavy/charge, flesh/armor impacts, poise-break crack,
guard-break, execution, finisher sting, loot rarity chimes incl.
legendary, level-up, destructible breaks, footsteps grass/stone, growls,
boss roar, potion, UI). Ambient beds per zone (village hearth/birds,
bamboo wind/creaks, wolf-den howls, shrine bells, grove drone/spores,
forest, crypt) crossfading with scheduled one-shots. Adaptive music:
exploration (dark D-minor pads + shakuhachi-style melody), combat taiko
intensity layer driven by aggro count, boss theme, warm town theme,
wife-narration underscore (the narrator is Renjiro's wife — alive in a coma in Emberfall Village, her spirit trapped beyond the Spirit Gate; narration available in English and Vietnamese). Master/SFX/music/ambient volume + mute (M).
