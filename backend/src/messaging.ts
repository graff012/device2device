import { getState } from "./state.js";
import { getConnection } from "./connections.js";
import { saveMessage } from "./storage.js";
import { handleFileOffer, handleFileAccept, handleFileComplete } from "./file-transfer.js";
import { notifyMessage, notifyMessageDelivered } from "./local.js";

type MessageCallback = (deviceId: string, deviceName: string, content: string, timestamp: number) => void;

let onMessageCallback: MessageCallback | null = null;

export function onMessage(cb: MessageCallback) {
  onMessageCallback = cb;
}

export function sendMessage(deviceId: string, content: string) {
  const socket = getConnection(deviceId);
  if (!socket) {
    console.log(`[messaging] No connection to ${deviceId}`);
    return;
  }

  const timestamp = Date.now();
  const messageId = crypto.randomUUID();

  socket.send(JSON.stringify({
    type: "message",
    messageId,
    content,
    timestamp,
  }));

  const state = getState();
  const peer = state.peers.get(deviceId);
  const name = peer?.deviceName || deviceId;
  saveMessage(deviceId, name, content, "sent", timestamp);
  notifyMessage(deviceId, name, content, timestamp, "sent", messageId);
}

export function handleIncomingMessage(deviceId: string, data: any) {
  if (data.type === "message" && onMessageCallback) {
    const state = getState();
    const peer = state.peers.get(deviceId);
    const name = peer?.deviceName || deviceId;
    saveMessage(deviceId, name, data.content, "received", data.timestamp);
    onMessageCallback(deviceId, name, data.content, data.timestamp);
    notifyMessage(deviceId, name, data.content, data.timestamp, "received", data.messageId);

    // Send delivery ACK back to sender
    if (data.messageId) {
      const socket = getConnection(deviceId);
      if (socket) {
        socket.send(JSON.stringify({
          type: "message-ack",
          messageId: data.messageId,
        }));
      }
    }
    return;
  }

  if (data.type === "message-ack") {
    notifyMessageDelivered(deviceId, data.messageId);
    return;
  }

  if (data.type === "file-offer") {
    handleFileOffer(deviceId, data);
    return;
  }

  if (data.type === "file-accept") {
    handleFileAccept(deviceId, data);
    return;
  }

  if (data.type === "file-complete") {
    handleFileComplete(deviceId, data);
    return;
  }
}
