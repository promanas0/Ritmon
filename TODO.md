# RITMON — TODO

## Phase 1 (Completed)
- [x] Scaffold full-stack monorepo (`client/` + `server/` + Prisma schema + asset sync script).
- [x] Implement Loading Screen, Main Lobby, Character Preview, Outfit Switcher, 3-slot Team Selector, and bottom-right PLAY button.
- [x] Implement playable Green Valley (`pehla.json`) Phaser 3 scene with collisions, camera follow, Guide Aria NPC, interactions, and mobile touch joystick.
- [ ] Playtest in browser at `http://localhost:5173/` and report any feel/layout tweaks before Phase 2.

## Phase 2 — Starter Gameplay & Battles
- [ ] Implement starter selection in `pehla_lab.json` (Lilbloom / Firebud / Aquapup)
- [ ] Implement tall-grass & biome wild encounter engine backed by `public/data/ritmons.json`
- [ ] Build turn-based battle scene using `moves.json`, `battle_vfx.png`, speed-based turn order, switching (max 3 active), and unscaled level stats
- [ ] Implement varied recruitment systems (defeat+interact, trust/quests, hidden discovery)
- [ ] Separate Player XP/Level and Ritmon XP/Level + evolution triggers

## Phase 3 — Complete Green Valley
- [ ] Connect all 5 Green Valley buildings (`pehla_house01`, `pehla_house02`, `pehla_lab`, `pehla_inn`, `pehla_house05`) with saved return coordinates
- [ ] Add Guide NPC dialogue & beginner quest chain
- [ ] Connect East Village Exit to Forest Maze (`pehla2.json`) with seamless chunk transition

## Phase 4 — Accounts, Database & Online Multiplayer
- [ ] Install/connect PostgreSQL and run Prisma migrations (`server/prisma/schema.prisma`)
- [ ] Implement auth (register/login/session) + permanent `RTM-XXXXXX` Player IDs
- [ ] Server-authoritative multiplayer position sync, nearby player visibility, friends, and chat channels

## Phase 5 — Custom Battle Rooms & Shared Arenas
- [ ] Room creation/joining with unique room codes, Team A/B assignment, Ready lock, Host controls
- [ ] Dedicated large shared Battle Arena map (`2v2` 4-player & `4v4` 8-player free movement + proximity challenge + simultaneous independent duels + 1 scored duel per player + tie-breaker)

## Phase 6 — Ten-Region Open World Expansion
- [ ] Wire existing maps (`pehla`–`pehla11` + 23 interiors) into Regions 1, 2, 3, 6, 7 and build remaining regions (Sun Desert, Azure Coast, Ember Lands, Sky Kingdom, Legendary Realm) with chunked loading

## Phase 7 — Polish
- [ ] Full HUD panel drag/resize/preset customization (PC + Mobile)
- [ ] Sound effects & regional music
- [ ] Reconnect & stress testing
