# Squad Wars — India's AR Multiplayer Laser Tag

Clean-room replication of the Light Wars concept, built for the Indian market.

## Project Structure

```
squad-wars/
├── android/        Kotlin Android shell (minSdk 26, no Flutter)
├── backend/        Node.js REST server (rooms, scoring, leaderboards)
└── game/           JavaScript game (camera AR + gyroscope aim + REST multiplayer)
```

## Quick Start

### 1. Backend

```bash
cd backend
cp .env.example .env        # edit GAME_BASE_URL for your host
npm install
npm run dev                 # starts on :3000
```

Verify: `curl http://localhost:3000/health`

### 2. Game (browser test — no Android needed)

```bash
# From repo root — serve game/ directly
npx serve . -p 3000
```

Open `http://localhost:3000/game/index.html?did=mydevice&backend=http://localhost:3000`
in two browser tabs. Create a room in one, join with the code in the other, hit Start.

### 3. Android Shell

Open `android/` in Android Studio (Ladybug / 2024.x+).

Before building:
- Add `app/google-services.json` from your Firebase project
- In `app/build.gradle.kts` set `BACKEND_URL` release buildConfigField to your server URL

```
./gradlew :app:installDebug
```

## How it works

```
Android app (Kotlin)
  └─ MainActivity: POST /api/game/launcher → gets game URL
  └─ GameActivity: WebView loads game URL (full-screen, camera permission granted)

Game JS (runs in WebView)
  ├─ config.js:  reads device_id from AndroidBridge + URL param
  ├─ ar.js:      getUserMedia (rear camera) + deviceorientation (gyro)
  ├─ network.js: REST polling at 150ms — create/join room, push hit events
  ├─ game.js:    canvas render loop — laser beams, opponent beacons, hit detection
  ├─ ui.js:      screen transitions (lobby → waiting → game → gameover)
  └─ main.js:    wires everything together

Backend (Node.js)
  ├─ POST /api/game/launcher  → game URL with session params
  ├─ GET  /api/game/config    → remote feature flags (festival mode, etc.)
  ├─ POST /api/room/create
  ├─ POST /api/room/join
  ├─ GET  /api/room/:code/state?since=<ts>   ← polling endpoint
  ├─ POST /api/room/:code/event              ← hit events
  ├─ POST /api/room/:code/heartbeat
  ├─ POST /api/room/:code/start
  ├─ GET  /api/leaderboard/global
  └─ GET  /api/leaderboard/venue/:venueId
```

## India moat features (build order)

| Phase | Feature | File to edit |
|---|---|---|
| ✅ Now | Core AR laser tag, room codes, REST multiplayer | all |
| Next | Hindi/Tamil/Telugu UI | `game/js/ui.js` + i18n JSON |
| Next | Venue leaderboard (GPS → college/society) | `backend/src/routes/leaderboard.js` |
| Next | WhatsApp deeplink squad invite | `game/js/main.js` |
| Next | Festival mode (Diwali/Holi shaders) | `game/js/game.js` + `backend/.env` |
| Next | WebRTC offline/hotspot P2P | new `game/js/p2p.js` |
| Later | UPI micro-tournament entry | `backend/src/routes/tournament.js` (stub ready) |

## Deployment

Backend: Render / Railway / Fly.io (free tier handles ~500 concurrent rooms)

Game JS: Same Node server (`/game` static route) or Cloudflare Pages

Android: Play Store — target tier-2/3 India cities, Hindi store listing
