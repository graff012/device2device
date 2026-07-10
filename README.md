# device2device

Peer-to-peer file sharing and chat for your local network. No server, no cloud, no accounts. Devices discover each other automatically when they're on the same WiFi.

## Features

- **Auto-discovery** — devices find each other via UDP broadcast, no configuration needed
- **Real-time chat** — instant messaging between any two devices on the LAN
- **File sharing** — send files via drag-and-drop or file picker, with transfer progress
- **Message history** — all conversations persisted in SQLite, survive app restarts
- **Delivery receipts** — messages show when they've been received by the other device
- **Editable device name** — click your name to rename it
- **Desktop app** — wraps the UI in a native window via Tauri (Linux)

## How it works

```
┌─────────────────────┐          UDP broadcast          ┌─────────────────────┐
│      Device A       │◄────────────────────────────────►│      Device B       │
│                     │    "I'm here, WS port 3001"      │                     │
│  UDP :9000          │                                  │  UDP :9000          │
│  WS server :3001    │◄────── WebSocket ──────────────►│  WS server :3002    │
│  React UI :5173     │     chat, files, acks            │  React UI :5173     │
└─────────────────────┘                                  └─────────────────────┘
```

1. Each device broadcasts its presence every 5 seconds on UDP port 9000
2. When a device hears a broadcast, it connects to that peer's WebSocket server
3. Messages and files flow directly between devices — no relay, no cloud
4. Each device stores its own chat history in a local SQLite database

## Tech stack

| Layer          | Technology                    |
|----------------|-------------------------------|
| Networking     | WebSocket (`ws`), UDP (`dgram`) |
| Backend        | Node.js, TypeScript            |
| Frontend       | React, Vite, TypeScript        |
| Desktop        | Tauri (Rust)                   |
| Storage        | SQLite (`better-sqlite3`)      |

## Getting started

### Prerequisites

- Node.js 18+
- Rust (for Tauri desktop build, optional)
- Two devices on the same local network

### Install

```bash
git clone https://github.com/graff012/device2device.git
cd device2device

# Backend
cd backend && npm install

# Frontend
cd ../frontend && npm install
```

### Run

You need the backend running plus either the browser frontend or the desktop app.

**Terminal 1 — Backend:**
```bash
cd backend
npm run dev
```

**Terminal 2 — Frontend (choose one):**

Browser:
```bash
cd frontend
npm run dev
# Open http://localhost:5173
```

Desktop (Tauri):
```bash
cd frontend
npm run tauri dev
```

### Running a second device

On another computer on the same WiFi, clone the repo and run the same commands. Change the port to avoid conflicts if testing on one machine:

```bash
cd backend
PORT=3002 DEVICE_NAME="Laptop" npm run dev
```

## Project structure

```
device2device/
├── backend/
│   └── src/
│       ├── index.ts           # WS server, connection routing, CLI
│       ├── state.ts           # In-memory peer state
│       ├── discovery.ts       # UDP broadcast discovery
│       ├── connections.ts     # WS client + server connection manager
│       ├── messaging.ts       # Send/receive + SQLite persistence
│       ├── file-transfer.ts   # Stream-based file send/receive
│       ├── storage.ts         # SQLite wrapper + settings
│       └── local.ts           # Frontend <-> backend protocol
├── frontend/
│   ├── src/
│   │   ├── App.tsx            # Chat UI, peer list, input
│   │   ├── useBackend.ts      # WebSocket hook (state + commands)
│   │   └── types.ts           # Re-exports from shared/
│   └── src-tauri/             # Tauri (Rust) desktop shell
├── shared/
│   └── types.ts               # Protocol type definitions
└── .gitignore
```

## How to send a file

1. Select a peer from the sidebar
2. Drag a file onto the chat area, or click **+ Attach File**
3. A progress bar appears — the file lands in `~/Downloads/device2device/` on the receiver

## How it's built

Messages follow this path:

```
Sender types     →  React UI         →  WebSocket to local backend
Local backend    →  WebSocket to peer backend
Peer backend     →  SQLite           →  WebSocket to peer's React UI
Peer UI          →  shows message
Peer backend     →  sends ACK        →  sender's backend
Sender UI        →  shows "delivered"
```

Files use a two-phase protocol: offer → accept → binary stream → complete. The transfer goes through the same WebSocket connection as chat messages.

## Configuration

Copy `backend/.env.example` to `backend/.env`:

```
PORT=3001
DEVICE_NAME=MyDesktop
```

Device name can also be changed from the UI. The name persists in SQLite.

## License

MIT
