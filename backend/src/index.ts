import "dotenv/config";
import { WebSocketServer } from "ws";
import WebSocket from "ws";
import { createState, getState } from "./state.js";
import { startDiscovery } from "./discovery.js";
import { connectToPeer, disconnectFromPeer, registerInbound, getConnection } from "./connections.js";
import { sendMessage, onMessage, handleIncomingMessage } from "./messaging.js";
import { getConnectedPeers } from "./connections.js";
import { initDb, saveContact, getSetting } from "./storage.js";
import { sendFile, handleFileChunk } from "./file-transfer.js";
import { registerLocal, notifyPeerJoined, notifyPeerLeft } from "./local.js";

const PORT = parseInt(process.env.PORT || "3001", 10);

initDb();

const DEVICE_NAME = process.env.DEVICE_NAME || getSetting("device_name", "Unnamed Device");

createState(DEVICE_NAME, PORT);

const state = getState();

const wss = new WebSocketServer({ port: PORT });

wss.on("listening", () => {
  console.log(`[server] WebSocket on port ${PORT}`);
});

wss.on("connection", (socket, req) => {
  const remoteAddr = req.socket.remoteAddress || "unknown";
  console.log(`[server] Incoming connection from ${remoteAddr}`);

  const identityTimeout = setTimeout(() => {
    if (socket.readyState === WebSocket.OPEN) {
      console.log(`[server] Identity timeout from ${remoteAddr}, closing`);
      socket.close();
    }
  }, 5000);

  socket.once("message", (data) => {
    clearTimeout(identityTimeout);
    try {
      const msg = JSON.parse(data.toString());

      // Local frontend connection
      if (msg.type === "local") {
        process.stdin.pause();
        console.log("[server] Terminal input disabled (UI connected)");
        registerLocal(socket, () => {
          process.stdin.resume();
          console.log("[server] Terminal input enabled");
        });
        return;
      }

      if (msg.type !== "identity") {
        console.log("[server] First message was not identity, closing");
        socket.close();
        return;
      }

      const { deviceId, deviceName } = msg;
      console.log(`[server] Identified as ${deviceName} (${deviceId})`);

      const existing = getConnection(deviceId);
      if (existing && existing.readyState === WebSocket.OPEN) {
        if (state.deviceId < deviceId) {
          console.log(`[server] Simultaneous connection clash: keeping incoming connection from ${deviceName} and closing outgoing`);
          disconnectFromPeer(deviceId);
        } else {
          console.log(`[server] Simultaneous connection clash: keeping outgoing connection and rejecting incoming from ${deviceName}`);
          socket.send(JSON.stringify({
            type: "identity",
            deviceId: state.deviceId,
            deviceName: state.deviceName,
          }));
          socket.close();
          return;
        }
      }

      registerInbound(deviceId, socket);

      socket.send(JSON.stringify({
        type: "identity",
        deviceId: state.deviceId,
        deviceName: state.deviceName,
      }));

      socket.on("message", (raw) => {
        try {
          const message = JSON.parse(raw.toString());
          handleIncomingMessage(deviceId, message);
          return;
        } catch {
          // Not JSON — try binary file chunk
        }
        if (Buffer.isBuffer(raw)) {
          handleFileChunk(deviceId, raw);
        }
      });

      socket.on("close", () => {
        console.log(`[server] ${deviceName} disconnected`);
      });
    } catch {
      console.log("[server] Malformed identity, closing");
      socket.close();
    }
  });

});

// Register message handler — prints incoming messages to the terminal
onMessage((_deviceId, deviceName, content, _timestamp) => {
  console.log(`\n${deviceName}: ${content}`);
});

// Stdin reader — type a message and press Enter to send to the first connected peer
process.stdin.setEncoding("utf8");
process.stdin.on("data", (input) => {
  const line = (input as string).trim();
  if (!line) return;

  // /send <peerId> <filePath> — send a file
  if (line.startsWith("/send ")) {
    const parts = line.slice(6).split(" ");
    const targetId = parts[0];
    const filePath = parts.slice(1).join(" ");
    if (!targetId || !filePath) {
      console.log("Usage: /send <peerId> <filePath>");
      return;
    }
    sendFile(targetId, filePath);
    return;
  }

  const peers = getConnectedPeers();
  if (peers.length === 0) {
    console.log("No connected peers yet");
    return;
  }

  sendMessage(peers[0], line);
});

const discovery = startDiscovery(
  (peer) => {
    saveContact(peer.deviceId, peer.deviceName, peer.lastSeen);
    connectToPeer(peer);
    notifyPeerJoined(peer);
  },
  (deviceId) => {
    disconnectFromPeer(deviceId);
    notifyPeerLeft(deviceId);
  },
);

// Re-broadcast when a new connection is established (faster discovery)
wss.on("connection", () => {
  discovery.rebroadcast();
});

// Graceful shutdown on Ctrl+C
let shuttingDown = false;

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("\n[server] Shutting down...");
  discovery.stop();
  wss.close();
  process.stdin.destroy();
  // Force exit: don't wait for WS connections to drain
  process.exit(0);
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
