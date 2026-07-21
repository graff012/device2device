import WebSocket from "ws";
import { getState, Peer } from "./state.js";
import { handleIncomingMessage } from "./messaging.js";
import { handleFileChunk } from "./file-transfer.js";

const connections = new Map<string, WebSocket>();

export function connectToPeer(peer: Peer) {
  const state = getState();

  if (connections.has(peer.deviceId)) return;

  const url = `ws://${peer.ip}:${peer.wsPort}`;
  console.log(`[connections] Connecting to ${peer.deviceName} at ${url}`);

  try {
    const socket = new WebSocket(url);

    socket.on("open", () => {
      console.log(`[connections] Connected to ${peer.deviceName}`);
      if (connections.has(peer.deviceId)) {
        console.log(`[connections] Already have connection to ${peer.deviceName}, closing outgoing socket`);
        socket.close();
        return;
      }
      connections.set(peer.deviceId, socket);

      socket.send(JSON.stringify({
        type: "identity",
        deviceId: state.deviceId,
        deviceName: state.deviceName,
      }));
    });

    socket.on("message", (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === "identity") {
          console.log(`[connections] Peer sent identity: ${msg.deviceName}`);
          return;
        }
        handleIncomingMessage(peer.deviceId, msg);
        return;
      } catch {
        // Not JSON — treat as binary file chunk
      }
      if (Buffer.isBuffer(data)) {
        handleFileChunk(peer.deviceId, data);
      }
    });

    socket.on("close", () => {
      console.log(`[connections] Disconnected from ${peer.deviceName}`);
      connections.delete(peer.deviceId);
      state.removePeer(peer.deviceId);
    });

    socket.on("error", (err) => {
      console.error(`[connections] Error with ${peer.deviceName}:`, err.message);
      connections.delete(peer.deviceId);
    });
  } catch (err) {
    console.error(`[connections] Failed to connect to ${peer.deviceName}:`, err);
  }
}

export function disconnectFromPeer(deviceId: string) {
  const socket = connections.get(deviceId);
  if (socket) {
    socket.close();
    connections.delete(deviceId);
  }
}

export function registerInbound(deviceId: string, socket: WebSocket) {
  if (connections.has(deviceId)) {
    console.log(`[connections] Duplicate connection from ${deviceId}, closing inbound`);
    socket.close();
    return;
  }
  connections.set(deviceId, socket);

  socket.on("close", () => connections.delete(deviceId));
  socket.on("error", () => connections.delete(deviceId));
}

export function getConnection(deviceId: string): WebSocket | undefined {
  return connections.get(deviceId);
}

export function getConnectedPeers(): string[] {
  return Array.from(connections.keys());
}
