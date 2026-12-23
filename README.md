# RITMON — 2D Pixel-Art Creature-Collecting Multiplayer RPG

> Explore a massive interconnected 2D pixel-art world, collect & upgrade 70+ original **Ritmons**, complete story missions, chat globally or privately in real time, and host **1v1, 2v2, 4v4, and 20-Player Custom Battle Arena Rooms**!

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Phaser 3](https://img.shields.io/badge/Phaser-3.88-8B5CF6)](https://phaser.io/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-4.8-010101?logo=socketdotio&logoColor=white)](https://socket.io/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)

---

## Core Features

### World & Exploration
- **34 Interconnected Tiled Maps (`32×32` pixel art):** 11 outdoor adventure zones (`pehla` → `pehla11`: Green Valley, Forest Maze, Item Shop Village, Frost Mountain Pass, Dense Jungle, Underground Caves, Ancient Ruins, Riverside Marketplace, Giant Temple, Deep Caverns) + 23 enterable house, shop, lab, inn, temple & healing-centre interiors.
- **Hidden Tall-Grass Encounters:** Short village grass stays safe; stepping into **big dark-green tall grass patches** rustles the blades with swaying leaf animations and triggers hidden wild Ritmon ambushes (including fierce no-escape encounters).
- **Story Missions & Escort Quests:** Start inside the Research Lab to pick your starter Ritmon, face **Rival Kai**, defeat roadblock trainers, and complete Green Valley's **Lost Little Girl (Meera)** escort quest with real NPC follow mechanics to unlock the East Road.
- **Responsive PC & Mobile Controls:** Full WASD / Arrow keys + Shift sprint + `E` interact on PC, plus an on-screen **PS5 / Handheld Emulator Controller** (8-direction tactile Cross D-Pad + `✕ ○ △ □` diamond buttons) on mobile & touch devices.

### 8 Playable Main Characters & Stumble-Style Full-Screen Lobby
- **Full-Screen Live Map Lobby:** Your chosen hero stands on a glowing podium over Green Valley — drag anywhere to rotate **360°**, manage your Active Team, jump into dedicated Character / Ritmon / Friends / Battle Rooms / Settings pages, or hit **`PLAY ▶`**.
- **8 Selectable Heroes (4-Direction Walk & Run Animations):**
  - `Dlicom Blue`, `Dlicom Green`, `Dlicom Purple`, `Dlicom Orange`
  - `Shadow Ninja`, `Flame Knight`, `Cyber Ranger`, `Emerald Mage`

### 70 Original Ritmons & Tactical Turn-Based Battles
- **70 Unique Creatures (`35 Base + 35 Evolved`):** Each with custom pixel art, elemental types, lore descriptions, passive abilities, height/weight, and true unscaled level-based HP & damage progression.
- **Level-Gated Skill Unlocks (`Lv. 1 / 5 / 10 / 15 / 20`):** Ritmons unlock new moves as they level up; at **Lv. 20** (when already knowing 4 skills), a **Skill Replace Dialog** lets you choose which old skill to forget & replace.
- **Level 50 Upgrade / Apex Evolution:** Every Ritmon unlocks a bigger, stronger **Lv. 50 Upgraded Form** with `+30%` combat stats and an Apex golden aura in battle.
- **Dedicated Jungle Battle Ground & Cinematic Animations:**
  - Hero **Rit Orb Send-Out Summon Animation** on battle start and switches.
  - Distinct **Physical Contact Rush** (Ritmon dashes across the clearing to strike & return) vs **Elemental Ranged Power Blasts** with mega VFX explosions, shockwaves, and screen shake.
  - **Web Audio Retro RPG Sound Engine** with unique sound effects for every move element, hits, heals, ambushes, and quests.
  - **Post-Battle Pet Choice:** Defeating wild Ritmons lets you choose **Make Pet (Recruit)** or **Leave Wild**.
  - **Persistent HP & Economy:** Post-battle HP stays persistent until you drink **Heal Bottles** (`100` coins / `+50 HP`, `500` coins / `+120 HP` bought exclusively at Item Shops) or visit **Nurse Mira / Innkeepers** for a free heal.

### Online Multiplayer, Supabase Cloud & Custom Battle Rooms
- **Supabase PostgreSQL Cloud Persistence:** Accounts (scrypt-hashed passwords + permanent `RTM-XXXXXX` Player IDs), saves, friendships, chat messages, and battle rooms stored securely with Row-Level Security (RLS).
- **7-Day Live Global Chat & Direct Private Chat (DM):** Real-time Socket.IO global chat visible to all players with 7-day cloud retention, virtual game-coordinate sharing (`📍 Pos`), plus 1-on-1 Direct Private Messaging with any player.
- **Free Fire-Style Custom Battle Rooms (`1v1`, `2v2`, `4v4`, `20P`):**
  - Custom Room Name, optional Password lock, Mode selector (`2`, `4`, `8`, or **`20 Players / 10v10`**), Main Level vs Fair Lv.50 toggle, HP rules (`Default / 100 / 200 / 500 / 2×`), Max Ritmons (`1 / 2 / 3 / 6`), and Items ON/OFF.
  - **4 Dedicated Tiled Battle Arena Maps:**
    - `arena_1v1` (`34×24`) — Championship Duel Stadium
    - `arena_2v2` (`48×34`) — Twin-Bridge River Colosseum
    - `arena_4v4` (`64×46`) — Grand Four-Pillar Colosseum
    - `arena_20p` (`96×72`) — **Grand 20-Player Emperor Colosseum** (Emperor Center Ring + NW Jungle + NE Crystal Ruins + SW River Island + SE Rocky Canyon)

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend & Engine** | React 19, TypeScript, Vite, Phaser 3 |
| **Backend & Realtime** | Node.js, Express 5, Socket.IO 4 |
| **Database** | Supabase (PostgreSQL 17, RLS) |
| **World Authoring** | Tiled Map Editor (`32×32` TMX → Phaser JSON) |

---

## Project Structure

```text
Ritmon/
├── client/                  # React + Vite + Phaser 3 game client
│   ├── public/
│   │   ├── data/            # ritmons.json (70), moves.json (41), items.json
│   │   ├── maps/            # outdoor/ (11), interiors/ (23), arenas/ (4)
│   │   ├── sprites/         # characters/ (8), npcs/ (9), ritmons/ (70), icons/, effects/
│   │   └── tilesets/        # 32x32 pixel-art tilesets
│   └── src/
│       ├── components/      # MainLobby, WorldHUD, BattleOverlay, GlobalChatPanel, BattleRoomsPage...
│       ├── game/            # PhaserCanvas, BootScene, WorldScene, soundFx, ritmonMath, worldGraph
│       └── state/           # useGameStore, useGlobalChat
├── server/                  # Express + Socket.IO + Supabase backend
│   ├── prisma/              # schema.prisma reference
│   └── src/                 # index.ts, store.ts, battleRooms.ts
└── scripts/                 # Asset sync & Tiled arena build scripts
```

---

## Getting Started (Local Development)

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/promanas0/Ritmon.git
cd Ritmon
npm --prefix client install
npm --prefix server install
```

### 2. Configure Environment (`server/.env`)
Copy `server/.env.example` to `server/.env` and fill in your Supabase credentials:
```env
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
JWT_SECRET="your-random-secret-key"
SUPABASE_URL="https://YOUR-PROJECT-REF.supabase.co"
SUPABASE_PUBLISHABLE_KEY="sb_publishable_..."
SUPABASE_SECRET_KEY="your-supabase-service-role-or-secret-key"
```
> **Note:** If `SUPABASE_SECRET_KEY` is left empty, the backend automatically falls back to local JSON storage for offline testing.

### 3. Build & Run
Start the backend server (port `4000`):
```bash
npm run build:server
npm --prefix server run start
```
In a second terminal, start the game client (port `5173`):
```bash
npm --prefix client run dev
```
Open **http://localhost:5173/** in your browser!

---

## Roadmap
- [x] Phase 1: Auth, Stumble-style Lobby, 8 Heroes, 34 Tiled Maps & Interiors
- [x] Phase 2: 70 Ritmons, Turn-Based Battles, Lv.1–20 Skill Unlocks, Lv.50 Upgrades, Web Audio SFX, Persistent HP
- [x] Phase 3: Village Story Quests (Lost Girl Escort), Trainer Roadblocks, Item Shops & Healing Centres
- [x] Phase 4: Supabase Cloud Persistence, 7-Day Global Chat, Direct Private Messages (DM)
- [x] Phase 5: Free Fire-Style Custom Battle Rooms (`1v1 / 2v2 / 4v4 / 20P`) & 4 Tiled Battle Arenas
- [ ] Phase 6: Real-time Overworld Multiplayer Avatars & Shared-Arena Simultaneous 1v1 Duel Sync
- [ ] Phase 7: World Expansion (All 10 Regions), Guilds, Ranked Seasons & Production Deployment

---

Built with passion by **[promanas0](https://github.com/promanas0)**.
