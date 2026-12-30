# Bureau 3D - Fleet Supervision Viewer

A lightweight Three.js / WebGL 3D office viewer for supervising fleet operations. Load `.glb` scenes exported from Blender and monitor agent status in real-time.

## Features

- **3D Scene Viewer**: Load `hq-base.glb` by default or drag-drop any `.glb` file
- **Camera Presets**: Overview, God's-Eye (top-down), CEO Center, and Reset
- **Visibility Toggles**: Show/hide interior walls, ceiling frame, and reference grid
- **Fleet Supervision**: Status beacons for `CEO_Center` and `Bot_01`..`Bot_16`
- **Inspector Panel**: View agent status, task, quota; dispatch tasks to idle bots
- **Real-time Updates**: SSE server for live fleet state updates

## Quick Start

```bash
cd bureau-3d
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

## With Real-time Server

```bash
npm run start
```

This runs both the Vite dev server and the SSE sync server concurrently.

## Production Build

```bash
npm run build
npm run preview
```

## Docker

```bash
# Build and run
docker compose up --build

# Development mode
docker compose --profile dev up
```

## Configuration

Copy `.env.example` to `.env` and configure:

```env
VITE_FLEET_DATA_URL=       # Custom fleet data endpoint
VITE_POLL_INTERVAL_MS=5000 # Polling interval when SSE unavailable
PORT=3001                  # Sync server port
FLEET_DB_URL=              # Optional Neon Postgres URL
FLEET_SYNC_TOKEN=          # Server-only Bearer token for write routes
ASSETS_DIR=                # Optional read-only folder of .glb and .blend files
```

## Write authentication

`POST /api/fleet`, `POST /api/fleet/dispatch`, `POST /api/model`, `POST /api/fleet/agent/:id/exploit`, and `PATCH /api/fleet/agent/:id` require `Authorization: Bearer $FLEET_SYNC_TOKEN`. The exploit route only appends `{ date, tache }` and ignores an identical pair.

The browser never receives `FLEET_SYNC_TOKEN`. In the private published app, drag-and-drop, the Mii editor, and bio edits call `PATCH /api/fleet/agent/:id` without that token. The server accepts those requests only when the host has already signed in the viewer and attached a verified identity header. Scripts and CI keep using the Bearer token.

`PATCH` accepts only `bio` (string, max 500), `position` (three finite numbers within bounds), `mii` (known enums and `#RRGGBB` colors), and `status` (`active` | `idle` | `blocked` | `offline`). Unknown ids return 404. Invalid bodies return 400. Missing auth returns 401.

`GET /api/assets` lists `.glb` and `.blend` files from `ASSETS_DIR`. The response contains the file name, size, date, and type, never an absolute path. A missing folder returns an empty list. The route does not write or delete files.

## Testing Custom GLB Files

1. **Drag & drop** any `.glb` file onto the viewer
2. **Click "Load .GLB"** to open a file picker
3. Station beacons auto-discover nodes named `CEO_Center`, `Bot_01`..`Bot_16`

## Fleet Data Format

Create `local-data/fleet.json` with agent data:

```json
{
  "timestamp": "2026-12-28T19:00:00Z",
  "agents": [
    {
      "id": "Bot_01",
      "label": "Bot 01",
      "zone": "North",
      "status": "active",
      "origin": "Local",
      "activity": "Processing",
      "currentTask": "Data analysis",
      "lastThought": "Processing batch",
      "tokenQuota": { "used": 12500, "limit": 50000 }
    }
  ]
}
```

The sync server watches this file and broadcasts updates via SSE.

## Fleet stream prototype

`GET /api/fleet/snapshot` returns a generic stream snapshot `{ version, ts, bots[], dispatches[] }`. `GET /api/fleet/stream?mode=delta` emits named SSE frames (`snapshot`, `delta`, `heartbeat`). The existing `/api/fleet/stream` feed stays available for the fleet list.

Enable **Flux live** in the viewer to load `public/models/fleet-stream.glb`, read `bot:<id>` extras, and apply live deltas. Rebuild the GLB with:

```bash
npx tsx scripts/write-stream-snapshot.ts
blender -b -P ../blender/stream_to_scene.py -- stream/snapshot.example.json public/models/fleet-stream.glb
```

## Vercel Deployment

The published app reads the live fleet from Neon through `/api/fleet` and `/api/health`. `public/data/fleet.example.json` is only the local demo fallback.

On the ship view, each pole is a raft module of instanced planks. Every non-archived bot of that pole gets a post, and the module grows when the pole gains a bot. Optional fields: `cradle: true` marks the bot that receives new bots, `isNew: true` or `createdAt` within 24 hours makes a bot appear on the cradle before walking to its module. Archived bots stay off the modules. Crew stays on the central deck.

## Project Structure

```
bureau-3d/
├── public/
│   ├── data/fleet.example.json  # Sample fleet data
│   └── models/hq-base.glb       # Default 3D scene
├── server/index.ts              # SSE sync server
├── src/
│   ├── components/
│   │   ├── SceneManager.ts      # Three.js scene controller
│   │   └── UI.ts                # UI components
│   ├── hooks/useFleet.ts        # Fleet state management
│   ├── types/                   # TypeScript types
│   └── main.ts                  # Entry point
└── vercel.json                  # Vercel config
```

## Privacy

This is a public repository. Keep all real data in `local-data/` or `*.local.*` files, which are gitignored. Never commit names, locations, tokens, or activity data.

## License

MIT
