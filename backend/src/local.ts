import WebSocket from "ws";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { sendMessage } from "./messaging.js";
import { sendFile } from "./file-transfer.js";
import { getState } from "./state.js";
import { getConnectedPeers } from "./connections.js";
import { getMessages, setSetting } from "./storage.js";

interface UploadState {
  deviceId: string;
  fileName: string;
  fileSize: number;
  tempPath: string;
  writeStream: fs.WriteStream;
  receivedBytes: number;
}

let localSocket: WebSocket | null = null;
const uploads = new Map<string, UploadState>();

const UPLOAD_DIR = path.join(os.tmpdir(), "d2d-uploads");

function ensureUploadDir() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

export function registerLocal(socket: WebSocket, onDisconnect?: () => void) {
  if (localSocket) {
    localSocket.close();
  }
  localSocket = socket;

  const state = getState();

  socket.send(JSON.stringify({
    type: "local:state",
    deviceId: state.deviceId,
    deviceName: state.deviceName,
    peers: state.getPeers().map(p => ({
      deviceId: p.deviceId,
      deviceName: p.deviceName,
      ip: p.ip,
      wsPort: p.wsPort,
      connected: getConnectedPeers().includes(p.deviceId),
      lastSeen: p.lastSeen,
    })),
  }));

  socket.on("message", (raw) => {
    // Try JSON first
    try {
      const msg = JSON.parse(raw.toString());
      handleLocalCommand(msg);
      return;
    } catch {
      // Not JSON — treat as binary upload chunk
    }
    if (Buffer.isBuffer(raw)) {
      handleUploadChunk(raw);
    }
  });

  socket.on("close", () => {
    localSocket = null;
    // Clean up any pending uploads
    for (const [, upload] of uploads) {
      upload.writeStream.close();
    }
    uploads.clear();
    onDisconnect?.();
    console.log("[local] Frontend disconnected");
  });

  console.log("[local] Frontend connected");
}

function handleLocalCommand(msg: any) {
  switch (msg.type) {
    case "local:send-message":
      sendMessage(msg.deviceId, msg.content);
      break;
    case "local:send-file":
      sendFile(msg.deviceId, msg.filePath);
      break;
    case "local:set-name": {
      const state = getState();
      state.deviceName = msg.name;
      setSetting("device_name", msg.name);
      console.log(`[local] Device name set to: ${msg.name}`);
      break;
    }
    case "local:get-history": {
      const history = getMessages(msg.deviceId);
      localSocket?.send(JSON.stringify({
        type: "local:history",
        deviceId: msg.deviceId,
        messages: history,
      }));
      break;
    }
    case "local:file-start": {
      if (uploads.size > 0) {
        console.log("[local] Rejecting upload: another upload is already in progress");
        break;
      }
      ensureUploadDir();
      const uploadId = randomUUID();
      const safeName = msg.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
      const tempPath = path.join(UPLOAD_DIR, `${uploadId}-${safeName}`);
      const writeStream = fs.createWriteStream(tempPath);

      uploads.set(uploadId, {
        deviceId: msg.deviceId,
        fileName: msg.fileName,
        fileSize: msg.fileSize,
        tempPath,
        writeStream,
        receivedBytes: 0,
      });

      // Acknowledge so the frontend can start sending chunks
      localSocket?.send(JSON.stringify({ type: "local:file-ready", uploadId }));
      console.log(`[local] Receiving upload: ${msg.fileName} (${msg.fileSize} bytes)`);
      break;
    }
    case "local:file-end": {
      const entry = uploads.entries().next();
      if (!entry.value) break;

      const [uploadId, upload] = entry.value;
      upload.writeStream.end(() => {
        console.log(`[local] Upload complete: ${upload.fileName}`);
        uploads.delete(uploadId);

        // Rename temp file to the original name before sending
        const cleanPath = path.join(UPLOAD_DIR, upload.fileName);
        try { fs.unlinkSync(cleanPath); } catch {}
        fs.renameSync(upload.tempPath, cleanPath);

        sendFile(upload.deviceId, cleanPath);
        setTimeout(() => {
          try { fs.unlinkSync(cleanPath); } catch {}
        }, 60_000);
      });
      break;
    }
  }
}

function handleUploadChunk(data: Buffer) {
  // Write to the first active upload (we handle one at a time)
  for (const upload of uploads.values()) {
    upload.writeStream.write(data);
    upload.receivedBytes += data.length;
    notifyFileProgress(upload.deviceId, upload.fileName, upload.receivedBytes, upload.fileSize);
    break;
  }
}

export function notifyPeerJoined(peer: any) {
  if (!localSocket) return;
  localSocket.send(JSON.stringify({
    type: "local:peer-joined",
    peer: {
      deviceId: peer.deviceId,
      deviceName: peer.deviceName,
      ip: peer.ip,
      wsPort: peer.wsPort,
      connected: true,
      lastSeen: peer.lastSeen,
    },
  }));
}

export function notifyPeerLeft(deviceId: string) {
  localSocket?.send(JSON.stringify({ type: "local:peer-left", deviceId }));
}

export function notifyMessage(deviceId: string, deviceName: string, content: string, timestamp: number, direction: string, messageId?: string) {
  localSocket?.send(JSON.stringify({
    type: "local:message",
    deviceId,
    deviceName,
    content,
    timestamp,
    direction,
    messageId,
  }));
}

export function notifyMessageDelivered(deviceId: string, messageId: string) {
  localSocket?.send(JSON.stringify({
    type: "local:message-delivered",
    deviceId,
    messageId,
  }));
}

export function notifyFileProgress(deviceId: string, fileName: string, received: number, total: number) {
  localSocket?.send(JSON.stringify({
    type: "local:file-progress",
    deviceId,
    fileName,
    received,
    total,
  }));
}

export function notifyFileComplete(deviceId: string, fileName: string, direction: "sent" | "received", size: number) {
  localSocket?.send(JSON.stringify({
    type: "local:file-complete",
    deviceId,
    fileName,
    direction,
    size,
    timestamp: Date.now(),
  }));
}
