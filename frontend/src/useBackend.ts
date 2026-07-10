import { useState, useEffect, useRef, useCallback } from "react";
import type { PeerInfo, Message, FileTransfer } from "./types";

const WS_URL = "ws://localhost:3001";

export function useBackend() {
  const [deviceId, setDeviceId] = useState("");
  const [deviceName, setDeviceNameState] = useState("");
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [messages, setMessages] = useState<Map<string, Message[]>>(new Map());
  const [fileTransfers, setFileTransfers] = useState<FileTransfer[]>([]);
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "local" }));
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        switch (data.type) {
          case "local:state":
            setDeviceId(data.deviceId);
            setDeviceNameState(data.deviceName);
            setPeers(data.peers);
            break;

          case "local:peer-joined": {
            setPeers((prev) => {
              const exists = prev.find((p) => p.deviceId === data.peer.deviceId);
              if (exists) {
                return prev.map((p) =>
                  p.deviceId === data.peer.deviceId ? { ...p, ...data.peer } : p
                );
              }
              return [...prev, data.peer];
            });
            break;
          }

          case "local:peer-left": {
            setPeers((prev) => prev.filter((p) => p.deviceId !== data.deviceId));
            break;
          }

          case "local:message": {
            const msg: Message = {
              deviceId: data.deviceId,
              deviceName: data.deviceName,
              content: data.content,
              timestamp: data.timestamp,
              direction: data.direction,
              messageId: data.messageId,
              status: data.direction === "sent" ? "sent" : undefined,
            };
            setMessages((prev) => {
              const next = new Map(prev);
              const existing = next.get(data.deviceId) || [];
              next.set(data.deviceId, [...existing, msg]);
              return next;
            });
            break;
          }

          case "local:message-delivered": {
            setMessages((prev) => {
              const next = new Map(prev);
              const existing = next.get(data.deviceId);
              if (!existing) return prev;
              next.set(data.deviceId, existing.map((m) =>
                m.messageId === data.messageId ? { ...m, status: "delivered" as const } : m
              ));
              return next;
            });
            break;
          }

          case "local:file-progress": {
            const ft: FileTransfer = {
              deviceId: data.deviceId,
              fileName: data.fileName,
              received: data.received,
              total: data.total,
            };
            setFileTransfers((prev) => {
              const idx = prev.findIndex(
                (t) => t.deviceId === ft.deviceId && t.fileName === ft.fileName
              );
              if (idx >= 0) {
                const next = [...prev];
                if (ft.received >= ft.total) {
                  next.splice(idx, 1);
                } else {
                  next[idx] = ft;
                }
                return next;
              }
              return [...prev, ft];
            });
            break;
          }

          case "local:file-complete": {
            const label = data.direction === "sent"
              ? `[File sent: ${data.fileName} (${formatFileSize(data.size)})]`
              : `[File received: ${data.fileName} (${formatFileSize(data.size)})]`;
            const msg: Message = {
              deviceId: data.deviceId,
              deviceName: "",
              content: label,
              timestamp: data.timestamp,
              direction: data.direction,
            };
            setMessages((prev) => {
              const next = new Map(prev);
              const existing = next.get(data.deviceId) || [];
              next.set(data.deviceId, [...existing, msg]);
              return next;
            });
            break;
          }

          case "local:history": {
            setMessages((prev) => {
              const next = new Map(prev);
              next.set(data.deviceId, data.messages);
              return next;
            });
            break;
          }
        }
      } catch {
        // ignore non-JSON
      }
    };

    ws.onclose = () => {
      console.log("WebSocket disconnected, retrying in 2s...");
      setTimeout(() => {
        // trigger reconnection via effect
        setDeviceId("");
      }, 2000);
    };

    return () => {
      ws.close();
    };
  }, []);

  const sendMessage = useCallback(
    (content: string) => {
      if (!selectedPeerId || !wsRef.current) return;
      wsRef.current.send(
        JSON.stringify({
          type: "local:send-message",
          deviceId: selectedPeerId,
          content,
        })
      );
    },
    [selectedPeerId]
  );

  const sendFile = useCallback(
    (filePath: string) => {
      if (!selectedPeerId || !wsRef.current) return;
      wsRef.current.send(
        JSON.stringify({
          type: "local:send-file",
          deviceId: selectedPeerId,
          filePath,
        })
      );
    },
    [selectedPeerId]
  );

  const uploadFile = useCallback(
    async (file: File) => {
      if (!selectedPeerId || !wsRef.current) return;
      const ws = wsRef.current;
      const CHUNK_SIZE = 64 * 1024;

      // Start the upload
      ws.send(JSON.stringify({
        type: "local:file-start",
        deviceId: selectedPeerId,
        fileName: file.name,
        fileSize: file.size,
      }));

      // Wait for ready signal before streaming
      await new Promise<void>((resolve) => {
        const handler = (event: MessageEvent) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === "local:file-ready") {
              ws.removeEventListener("message", handler);
              resolve();
            }
          } catch {}
        };
        ws.addEventListener("message", handler);
      });

      // Stream the file in chunks
      let offset = 0;
      while (offset < file.size) {
        const chunk = file.slice(offset, offset + CHUNK_SIZE);
        const buffer = await chunk.arrayBuffer();
        ws.send(buffer);
        offset += buffer.byteLength;
      }

      // Signal end
      ws.send(JSON.stringify({ type: "local:file-end" }));
    },
    [selectedPeerId]
  );

  const requestHistory = useCallback(
    (deviceId: string) => {
      if (!wsRef.current) return;
      wsRef.current.send(JSON.stringify({
        type: "local:get-history",
        deviceId,
      }));
    },
    []
  );

  const setDeviceName = useCallback(
    (name: string) => {
      if (!wsRef.current) return;
      wsRef.current.send(JSON.stringify({
        type: "local:set-name",
        name,
      }));
      setDeviceNameState(name);
    },
    []
  );

  const peerMessages = selectedPeerId ? messages.get(selectedPeerId) || [] : [];

  return {
    deviceId,
    deviceName,
    setDeviceName,
    peers,
    messages: peerMessages,
    fileTransfers,
    selectedPeerId,
    setSelectedPeerId,
    sendMessage,
    sendFile,
    uploadFile,
    requestHistory,
  };
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
