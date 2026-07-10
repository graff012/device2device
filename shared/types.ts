/** A device discovered on the LAN */
export interface PeerInfo {
  deviceId: string;
  deviceName: string;
  ip: string;
  wsPort: number;
  connected: boolean;
  lastSeen: number;
}

/** A chat message */
export interface ChatMessage {
  deviceId: string;
  deviceName: string;
  content: string;
  timestamp: number;
  direction: "sent" | "received";
  messageId?: string;
  status?: "sent" | "delivered";
}

/** File transfer progress */
export interface FileTransfer {
  deviceId: string;
  fileName: string;
  received: number;
  total: number;
}

// Protocol message types
export interface LocalState {
  type: "local:state";
  deviceId: string;
  deviceName: string;
  peers: PeerInfo[];
}

export interface LocalPeerJoined {
  type: "local:peer-joined";
  peer: PeerInfo;
}

export interface LocalPeerLeft {
  type: "local:peer-left";
  deviceId: string;
}

export interface LocalMessage {
  type: "local:message";
  deviceId: string;
  deviceName: string;
  content: string;
  timestamp: number;
  direction: "sent" | "received";
}

export interface LocalFileProgress {
  type: "local:file-progress";
  deviceId: string;
  fileName: string;
  received: number;
  total: number;
}

export interface LocalFileComplete {
  type: "local:file-complete";
  deviceId: string;
  fileName: string;
  direction: "sent" | "received";
  size: number;
  timestamp: number;
}

export interface LocalHistory {
  type: "local:history";
  deviceId: string;
  messages: ChatMessage[];
}

export interface LocalFileReady {
  type: "local:file-ready";
  uploadId: string;
}
