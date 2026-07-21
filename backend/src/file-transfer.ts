import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { getConnection } from "./connections.js";
import { getState } from "./state.js";
import { notifyFileProgress, notifyFileComplete } from "./local.js";

interface SendTransfer {
  deviceId: string;
  transferId: string;
  filePath: string;
  fileName: string;
  fileSize: number;
}

interface ReceiveTransfer {
  deviceId: string;
  transferId: string;
  fileName: string;
  fileSize: number;
  writeStream: fs.WriteStream;
  tempPath: string;
  receivedBytes: number;
}

const sendTransfers = new Map<string, SendTransfer>();
const receiveTransfers = new Map<string, ReceiveTransfer>();

const DOWNLOADS_DIR = path.join(os.homedir(), "Downloads", "device2device");

function ensureDownloadsDir() {
  fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });
}

export function sendFile(deviceId: string, filePath: string) {
  const socket = getConnection(deviceId);
  if (!socket) {
    console.log(`[file-transfer] No connection to ${deviceId}`);
    return;
  }

  if (!fs.existsSync(filePath)) {
    console.log(`[file-transfer] File not found: ${filePath}`);
    return;
  }

  const stats = fs.statSync(filePath);
  const transferId = randomUUID();
  const fileName = path.basename(filePath);

  sendTransfers.set(transferId, { deviceId, transferId, filePath, fileName, fileSize: stats.size });

  socket.send(JSON.stringify({
    type: "file-offer",
    transferId,
    fileName,
    fileSize: stats.size,
  }));

  console.log(`[file-transfer] Offered ${fileName} (${stats.size} bytes) to ${deviceId}`);
}

export function handleFileOffer(deviceId: string, data: any) {
  const { transferId, fileName, fileSize } = data;
  const state = getState();
  const peer = state.peers.get(deviceId);
  const peerName = peer?.deviceName || deviceId;

  console.log(`[file-transfer] Offer from ${peerName}: ${fileName} (${fileSize} bytes)`);

  // Prevent concurrent incoming transfers from the same peer to avoid chunk interleaving
  for (const transfer of receiveTransfers.values()) {
    if (transfer.deviceId === deviceId) {
      console.log(`[file-transfer] Rejecting duplicate file offer for ${fileName} from ${deviceId}`);
      return;
    }
  }

  // Sanitize the filename to prevent directory traversal attacks
  const safeFileName = path.basename(fileName.replace(/\\/g, "/")).replace(/\//g, "") || "downloaded_file";

  ensureDownloadsDir();

  let destName = safeFileName;
  let counter = 1;
  while (fs.existsSync(path.join(DOWNLOADS_DIR, destName))) {
    const ext = path.extname(safeFileName);
    const base = path.basename(safeFileName, ext);
    destName = `${base} (${counter})${ext}`;
    counter++;
  }

  const tempPath = path.join(DOWNLOADS_DIR, destName + ".part");
  const writeStream = fs.createWriteStream(tempPath);

  receiveTransfers.set(transferId, {
    deviceId,
    transferId,
    fileName: safeFileName,
    fileSize,
    writeStream,
    tempPath,
    receivedBytes: 0,
  });

  const socket = getConnection(deviceId);
  if (socket) {
    socket.send(JSON.stringify({ type: "file-accept", transferId }));
    console.log(`[file-transfer] Accepted ${fileName}`);
  }
}

export function handleFileAccept(deviceId: string, data: any) {
  const { transferId } = data;
  const transfer = sendTransfers.get(transferId);
  if (!transfer) {
    console.log(`[file-transfer] Unknown accept for ${transferId}`);
    return;
  }

  console.log(`[file-transfer] Starting send: ${transfer.fileName}`);

  const socket = getConnection(deviceId);
  if (!socket) return;

  const readStream = fs.createReadStream(transfer.filePath, { highWaterMark: 64 * 1024 });
  let sentBytes = 0;

  readStream.on("data", (chunk: Buffer) => {
    socket.send(chunk);
    sentBytes += chunk.length;
    notifyFileProgress(deviceId, transfer.fileName, sentBytes, transfer.fileSize);
  });

  readStream.on("end", () => {
    socket.send(JSON.stringify({ type: "file-complete", transferId }));
    console.log(`[file-transfer] Sent ${transfer.fileName} (${sentBytes} bytes)`);
    notifyFileComplete(deviceId, transfer.fileName, "sent", sentBytes);
    sendTransfers.delete(transferId);
  });

  readStream.on("error", (err) => {
    console.error(`[file-transfer] Error sending ${transfer.fileName}:`, err.message);
    sendTransfers.delete(transferId);
  });
}

export function handleFileChunk(deviceId: string, data: Buffer) {
  for (const transfer of receiveTransfers.values()) {
    if (transfer.deviceId === deviceId) {
      transfer.writeStream.write(data);
      transfer.receivedBytes += data.length;
      notifyFileProgress(deviceId, transfer.fileName, transfer.receivedBytes, transfer.fileSize);
      return;
    }
  }
}

export function handleFileComplete(deviceId: string, data: any) {
  const { transferId } = data;
  const transfer = receiveTransfers.get(transferId);
  if (!transfer) {
    console.log(`[file-transfer] Unknown complete for ${transferId}`);
    return;
  }

  transfer.writeStream.end(() => {
    const finalPath = transfer.tempPath.replace(/\.part$/, "");
    fs.renameSync(transfer.tempPath, finalPath);
    const total = (transfer.receivedBytes / (1024 * 1024)).toFixed(1);
    console.log(`[file-transfer] Saved ${transfer.fileName} (${total} MB) to ${finalPath}`);
    notifyFileComplete(deviceId, transfer.fileName, "received", transfer.receivedBytes);
    receiveTransfers.delete(transferId);
  });
}
