export interface Peer {
  deviceId: string;
  deviceName: string;
  ip: string;
  wsPort: number;
  lastSeen: number;
}

class AppState {
  deviceId: string;
  deviceName: string;
  wsPort: number;
  peers: Map<string, Peer>;

  constructor(deviceName: string, wsPort: number) {
    this.deviceId = crypto.randomUUID();
    this.deviceName = deviceName;
    this.wsPort = wsPort;
    this.peers = new Map();
  }

  addOrUpdatePeer(peer: Peer): boolean {
    const isNew = !this.peers.has(peer.deviceId);
    this.peers.set(peer.deviceId, peer);
    return isNew;
  }

  removePeer(deviceId: string): void {
    this.peers.delete(deviceId);
  }

  removeStalePeers(timeoutMs: number): string[] {
    const now = Date.now();
    const removed: string[] = [];
    for (const [id, peer] of this.peers) {
      if (now - peer.lastSeen > timeoutMs) {
        this.peers.delete(id);
        removed.push(id);
      }
    }

    return removed;
  }

  getPeers(): Peer[] {
    return Array.from(this.peers.values());
  }
}

let instance: AppState | null = null;

export function createState(deviceName: string, wsPort: number): AppState {
  instance = new AppState(deviceName, wsPort);
  return instance;
}

export function getState(): AppState {
  if (!instance)
    throw new Error("State not initialized. Call createState() first.");
  return instance;
}
