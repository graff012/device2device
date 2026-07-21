import { useRef, useEffect, useState } from "react";
import { useBackend } from "./useBackend";

export default function App() {
  const {
    deviceName,
    setDeviceName,
    peers,
    messages,
    fileTransfers,
    selectedPeerId,
    setSelectedPeerId,
    sendMessage,
    uploadFile,
    requestHistory,
  } = useBackend();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const peerFileTransfer = selectedPeerId
    ? fileTransfers.find((t) => t.deviceId === selectedPeerId)
    : null;

  useEffect(() => {
    if (selectedPeerId) {
      requestHistory(selectedPeerId);
    }
  }, [selectedPeerId, requestHistory]);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSaveName = () => {
    if (nameDraft.trim()) {
      setDeviceName(nameDraft.trim());
    }
    setEditingName(false);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (peerFileTransfer) return;
    const file = e.target.files?.[0];
    if (file) {
      uploadFile(file);
    }
    // Reset so the same file can be selected again
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div style={{ display: "flex", height: "100vh", fontFamily: "monospace" }}>
      {/* Sidebar — peer list */}
      <div style={{
        width: 260,
        borderRight: "1px solid #333",
        background: "#1a1a2e",
        color: "#eee",
        display: "flex",
        flexDirection: "column",
      }}>
        <div style={{ padding: 16, borderBottom: "1px solid #333" }}>
          <div style={{ fontSize: 14, color: "#888" }}>device2device</div>
          {editingName ? (
            <form
              onSubmit={(e) => { e.preventDefault(); handleSaveName(); }}
              style={{ display: "flex", gap: 4, marginTop: 2 }}
            >
              <input
                defaultValue={deviceName}
                onChange={(e) => setNameDraft(e.target.value)}
                autoFocus
                style={{
                  flex: 1,
                  padding: "4px 8px",
                  borderRadius: 4,
                  border: "1px solid #0f3460",
                  background: "#1a1a2e",
                  color: "#eee",
                  fontSize: 14,
                  fontFamily: "monospace",
                  outline: "none",
                }}
              />
              <button type="submit" style={{ background: "transparent", border: "none", color: "#4caf50", cursor: "pointer", fontSize: 14 }}>
                Save
              </button>
            </form>
          ) : (
            <div
              style={{ fontSize: 16, fontWeight: "bold", cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}
              onClick={() => { setNameDraft(deviceName); setEditingName(true); }}
              title="Click to rename"
            >
              {deviceName}
              <span style={{ fontSize: 11, color: "#666" }}>(edit)</span>
            </div>
          )}
        </div>

        <div style={{ flex: 1, overflow: "auto" }}>
          {peers.length === 0 && (
            <div style={{ padding: 16, color: "#666", fontSize: 13 }}>
              No peers discovered yet
            </div>
          )}
          {peers.map((peer) => (
            <div
              key={peer.deviceId}
              onClick={() => setSelectedPeerId(peer.deviceId)}
              style={{
                padding: "12px 16px",
                cursor: "pointer",
                background: selectedPeerId === peer.deviceId ? "#16213e" : "transparent",
                borderLeft: selectedPeerId === peer.deviceId ? "3px solid #0f3460" : "3px solid transparent",
              }}
            >
              <div style={{ fontSize: 14 }}>
                <span style={{
                  display: "inline-block",
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: peer.connected ? "#4caf50" : "#666",
                  marginRight: 8,
                }} />
                {peer.deviceName}
              </div>
              <div style={{ fontSize: 11, color: "#888", marginTop: 2 }}>
                {peer.connected ? "Online now" : formatRelativeTime(peer.lastSeen)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Main — chat area */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", background: "#16213e", color: "#eee" }}>
        {!selectedPeerId ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#666" }}>
            Select a peer to start chatting
          </div>
        ) : (
          <>
            {/* Messages */}
            <div
              style={{ flex: 1, overflow: "auto", padding: 16 }}
              onDragOver={(e) => { e.preventDefault(); }}
              onDrop={(e) => {
                e.preventDefault();
                if (peerFileTransfer) return;
                const file = e.dataTransfer.files?.[0];
                if (file) uploadFile(file);
              }}
            >
              {messages.map((msg, i) => {
                const isFile = msg.content.startsWith("[File ");
                return (
                <div
                  key={i}
                  style={{
                    marginBottom: 12,
                    display: "flex",
                    justifyContent: msg.direction === "sent" ? "flex-end" : "flex-start",
                  }}
                >
                  <div style={{
                    maxWidth: "70%",
                    padding: isFile ? "6px 12px" : "8px 14px",
                    borderRadius: 12,
                    background: isFile ? "transparent" : (msg.direction === "sent" ? "#0f3460" : "#1a1a2e"),
                    border: isFile ? "1px dashed #444" : "1px solid #333",
                  }}>
                    <div style={{
                      fontSize: 14,
                      wordBreak: "break-word",
                      color: isFile ? "#888" : "#eee",
                      fontStyle: isFile ? "italic" : "normal",
                    }}>
                      {msg.content}
                    </div>
                    <div style={{ fontSize: 10, color: "#888", marginTop: 4, display: "flex", alignItems: "center", gap: 4 }}>
                      {msg.direction === "sent" && msg.status === "delivered" && (
                        <span style={{ color: "#4caf50" }}>delivered</span>
                      )}
                      {new Date(msg.timestamp).toLocaleTimeString()}
                    </div>
                  </div>
                </div>
                );
              })}
              {messages.length === 0 && (
                <div style={{ textAlign: "center", color: "#666", marginTop: 40 }}>
                  No messages yet. Say hello!
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* File transfer progress */}
            {peerFileTransfer && (
              <div style={{
                margin: "0 16px",
                padding: "10px 14px",
                background: "#1a1a2e",
                border: "1px solid #333",
                borderRadius: 8,
              }}>
                <div style={{ fontSize: 12, color: "#888", marginBottom: 4 }}>
                  {peerFileTransfer.fileName} ({formatSize(peerFileTransfer.received)} / {formatSize(peerFileTransfer.total)})
                </div>
                <div style={{
                  height: 4,
                  background: "#333",
                  borderRadius: 2,
                  overflow: "hidden",
                }}>
                  <div style={{
                    height: "100%",
                    width: `${(peerFileTransfer.received / peerFileTransfer.total) * 100}%`,
                    background: "#4caf50",
                    borderRadius: 2,
                    transition: "width 0.2s",
                  }} />
                </div>
              </div>
            )}

            {/* Input area */}
            <div style={{ borderTop: "1px solid #333", padding: 16 }}>
              {/* File send button */}
              <div style={{ marginBottom: 8 }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  onChange={handleFileSelect}
                  style={{ display: "none" }}
                />
                <button
                  disabled={!!peerFileTransfer}
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    padding: "6px 14px",
                    borderRadius: 6,
                    border: "1px solid #333",
                    background: "transparent",
                    color: peerFileTransfer ? "#444" : "#888",
                    fontSize: 13,
                    fontFamily: "monospace",
                    cursor: peerFileTransfer ? "not-allowed" : "pointer",
                  }}
                >
                  {peerFileTransfer ? "Transfer in progress..." : "+ Attach File"}
                </button>
              </div>

              {/* Message send row */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const input = (e.target as HTMLFormElement).message as HTMLInputElement;
                  if (input.value.trim()) {
                    sendMessage(input.value.trim());
                    input.value = "";
                  }
                }}
                style={{ display: "flex", gap: 8 }}
              >
                <input
                  name="message"
                  autoFocus
                  placeholder="Type a message..."
                  style={{
                    flex: 1,
                    padding: "10px 14px",
                    borderRadius: 8,
                    border: "1px solid #333",
                    background: "#1a1a2e",
                    color: "#eee",
                    fontSize: 14,
                    fontFamily: "monospace",
                    outline: "none",
                  }}
                />
                <button
                  type="submit"
                  style={{
                    padding: "10px 20px",
                    borderRadius: 8,
                    border: "none",
                    background: "#0f3460",
                    color: "#eee",
                    fontSize: 14,
                    fontFamily: "monospace",
                    cursor: "pointer",
                  }}
                >
                  Send
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatRelativeTime(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return "Seen just now";
  if (seconds < 3600) return `Seen ${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `Seen ${Math.floor(seconds / 3600)} hr ago`;
  return `Seen ${Math.floor(seconds / 86400)} days ago`;
}
