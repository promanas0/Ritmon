# RITMON — Development Progress

## Current Status: Phase 1 + Phase 2 Core Gameplay + Stumble Lobby + PS5 Controller + Hidden Grass Live (`http://localhost:5173/`)

### Completed Asset Pipeline (External Authoring Workspace: `C:\my all works\map editor`)
- 11 interconnected outdoor Tiled maps (`pehla.tmx`–`pehla11.tmx`) & 23 indoor Tiled maps (`public/maps/interiors/*.tmx`).
- 8 playable character walk-cycle sprite sheets (`128×128`) + portraits & full art (`Dlicom Blue/Green/Purple/Orange` + `Shadow Ninja`, `Flame Knight`, `Cyber Ranger`, `Emerald Mage`).
- 70 original Ritmon creature sprites (`96×96` battle + `32×32` overworld — re-extracted with exact unclipped bottom bounds), 16-effect Battle VFX sheet (`256×256`), `ritmons.json`, `moves.json` (41 moves + 15-element type chart), and `items.json`.
- **Pixel-Art UI & Item Icons (`48×48` transparent PNGs):** `bag.png`, `potion_small.png` (100 coins/+50 HP), `potion_super.png` (500 coins/+120 HP), `rit_orb.png`, `coin.png`, `heal_heart.png`.
- **8 Custom Extracted NPC Sprites (`48×48` transparent PNGs) + Little Girl Meera:** `npc_blacksmith.png`, `npc_innkeeper.png`, `npc_shopkeeper.png`, `npc_guide.png`, `npc_nurse.png`, `npc_professor.png`, `npc_gardener.png`, `npc_mystic.png`, `npc_little_girl.png`.

### Completed Systems
- **Auth & Accounts:** Username + Password registration/login (`server/src/store.ts`, `AuthScreen.tsx`) with scrypt password hashing, signed session tokens, permanent `RTM-XXXXXX` Player IDs, and automatic server-side save persistence (including `lostGirlQuest` state).
- **Game-Wide Pixel RPG Typography & Big NPC Dialogues (`index.html`, `global.css`, `WorldHUD.tsx`):** Unified retro RPG font system (`Silkscreen` + `Chakra Petch`), large portrait-framed RPG NPC dialogue boxes with glossy Accept/Battle/Continue buttons, and live top-left Mission Tracker pill.
- **First Village Lost Daughter Escort Mission (`WorldScene.ts`):**
  - **Father Ramesh** guards the East Road exit (`pehla` → `pehla2`) until you accept his mission and bring back his lost daughter **Meera**.
  - **Little Girl Meera** (`npc_little_girl.png`) waits beside House 1 (`tileX: 20, tileY: 12`): before accepting Papa's quest she cries *"Mai ghum ho gayi hu!"*; after accepting Papa's quest she physically follows behind the player across Green Valley back to Father Ramesh for `+200 Coins`, `+80 XP`, and unlocking the East Road!
- **Mandatory Trainer Roadblocks (Zero Re-Challenges):** Undefeated trainers (`Scout Leo`, `Rival Kai`, `Ranger Mira`, `Mystic Zane`, `Forge Dax`, `Ace Nova`) intercept and block passage until defeated; defeated trainers are locked synchronously and permanently so they never re-challenge.
- **Dedicated Pixel-Art Jungle Battle Ground (`BattleOverlay.tsx`, `BattleMapBackdrop.tsx`, `soundFx.ts`):**
  - Clean open sandy/stone oval battle clearing in the center surrounded on all 4 sides by dense pixel-art jungle trees, bushes, ferns, and wildflowers (`base.png` + `grass.png`).
  - **Silky-Smooth Zero-Black-Screen Map Transitions (`WorldScene.ts`):** Target map JSON & tilesets preload before fading, adjacent neighbor maps prefetch in the background, loader safety guards prevent hangs, and HUD state deduplication eliminates idle React re-renders.
  - **Hero Send-Out Summon Animation:** Human hero throws a spinning Rit Orb with flash burst & bounce summon on battle start and switches.
  - **Web Audio Retro RPG SFX (`soundFx.ts`):** Distinct sound effects for every move element (Fire, Water, Grass, Electric, Ice, Shadow/Void, Rock/Metal, Dragon, Wind, Physical Tackle), summon, heal, grass rustle, ambush, and quest completion.
  - **Post-Victory Wild Pet Choice:** Defeating a wild Ritmon pops a clear **Make Pet (Recruit)** vs **Don't Recruit (Leave Wild)** choice.
  - **Strict Persistent HP:** Every Ritmon keeps its exact remaining HP (including `0 HP` fainted state) after battles until healed with a Heal Bottle or at Nurse Mira / Innkeeper.
- **Stumble-Run Style Full-Screen Lobby (`MainLobby.tsx`, `MapStagePreview.tsx`):** Full-viewport `100% × 100dvh` Green Valley live map stage with big hero on a glowing podium, pure mouse/touch 360° drag rotation, floating colorful arcade docks (`CHARACTERS`, `RITMONS`, `FRIENDS`, `BATTLE ROOMS`, `ACTIVE TEAM`), coin counter pill, and massive bottom-right `PLAY ▶` button, plus dedicated full pages for every menu option.
- **Full-Screen Battle Arena (`BattleOverlay.tsx`):** `100% × 100dvh` battlefield with **physical Tackle/Rush lunge animations** (Ritmon dashes across screen to hit & returns), elemental projectile streaks, `battle_vfx.png` impact bursts, floating damage numbers, pixel-art Bag/Bottle/Orb icons, and **Run vs No-Run** support (normal wilds allow Run; fierce/rare ambushes & trainers lock Run).
- **Hidden Tall Grass Encounters & Rustling Animation (`WorldScene.ts`, `worldEncounters.ts`):** Wild Ritmons stay hidden inside tall grass/cave floors; walking through grass spawns animated rustling grass blades/particles at the player's feet and triggers dramatic pop-out wild encounters (`! WILD RITMON !` / `‼ FIERCE AMBUSH ‼`) after walking in grass.
- **PS5 / Handheld Emulator Controller HUD (`WorldHUD.tsx`):** Tactile bottom-left Cross D-Pad (8-direction touch/drag) + bottom-right PlayStation 4-button diamond (`✕` Interact, `○` Run, `△` Bag, `□` Lobby) with real pixel-art `bag.png` and `coin.png` icons.
- **Seamless World, Custom NPCs, Shop & Healing:** Automatic walk-in portals across all 11 outdoor maps + 23 interiors, custom extracted NPCs for Guide Aria, Professor Elmwood, Shopkeepers, Nurse Mira, Innkeeper, Blacksmith, Gardener, and Mystic Trainers; Starter Picker (`pehla_lab`) → Rival Kai duel; Item Shop (`100` / `500` coin Heal Bottles) & free Healing Centres.

### Upcoming Phases
- **Phase 3 (Next):** Quests, NPC guide quest chains, exploration discovery tracking, and creature recruitment conditions.
- **Phase 4:** PostgreSQL + Prisma persistence, real-time Socket.IO multiplayer player movement, friends requests, and chat.
- **Phase 5:** Custom Battle Rooms (`1v1`, shared-arena `2v2`, shared-arena `4v4` with server-authoritative duels & team scoring).
- **Phase 6:** Full 10-region open world expansion with chunked loading.
- **Phase 7:** HUD customization drag/resize, sound effects/music, and performance optimization.


## Latest Multiplayer, Rooms, Battle UI & Arena Upgrade
- **Passwordless Custom Battle Rooms + Separate Create Room Screen + Free Slot Switching**:
  - Removed room passwords completely (`battleRooms.ts`, `BattleRoomsPage.tsx`); players join strictly by Room Code or clicking an open room.
  - Clicking `✚ CREATE ROOM` opens a separate dedicated Create Room screen with `1v1`, `2v2`, `4v4`, and `20 Players` match options, Main Level/Fair Lv.50 toggle, HP rule, Max Ritmons, and Items ON/OFF.
  - Added `POST /api/rooms/:code/slot` (`moveRoomSlot`) so players can click any open slot in Team A or Team B to switch slots live.
- **12-Player Open-World Live Server Channels & Distinct Village 1 House Spawns**:
  - Added `server/src/worldServers.ts` (`MAX_PLAYERS_PER_WORLD_SERVER = 12`) and Socket.IO events `world:join`, `world:move`, `world:leave`, `world:players`, `world:player_moved`.
  - Pressing `PLAY ▶` joins an active 12-player server channel (`Server #1`, `Server #2`, ...) and assigns each Village 1 player to a distinct Village 1 house/spot while rendering other online players live in `WorldScene.ts`.
- **Battle UI, Name Bug Fix, Rising Damage Numbers & HUD Cleanup**:
  - Removed the top-left `mission-tracker-pill` from `WorldHUD.tsx` and added a compact live server channel pill (`🌐 Server #1 · X/12`).
  - Fixed `BattleOverlay.tsx` so Player's Name+HP card sits directly above Player's Ritmon (left) and Enemy's Name+HP card sits directly above Enemy's Ritmon (right) — eliminating the visual overlap where opponent's name appeared above the player's Ritmon.
  - Widened the clean center battle clearing in `BattleMapBackdrop.tsx` and moved both Ritmons inward so neither overlaps jungle trees.
  - Upgraded floating damage popups (`-24`, `-52`, `+50 HP`) with bold outlined high-visibility rising animation directly above the hit Ritmon.
- **Improved 4 Tiled Battle Arenas with Side Heal Platforms**:
  - Upgraded `arena_1v1`, `arena_2v2`, `arena_4v4`, and `arena_20p` (`.tmx` + `.json`) with `HealPads` object layers along the arena sides.
  - Wired glowing pulsing emerald `💚 HEAL PAD` zones in `WorldScene.ts` that heal the player's entire Ritmon team to 100% HP on step-in with sound & particle effects.
