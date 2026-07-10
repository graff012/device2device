import dgram from "node:dgram";
import { getState, Peer } from "./state.js";

const DISCOVERY_PORT = 9000;
const BROADCAST_MS = 5000;
const TIMEOUT_MS = 15000;

export function startDiscovery(
  onNewPeer?: (peer: Peer) => void,
  onPeerLost?: (deviceId: string) => void,
) {
  const state = getState();

  const socket = dgram.createSocket({
    type: "udp4",
    reuseAddr: true,
    reusePort: true,
  });

  const broadcast = () => {
    const msg = Buffer.from(
      JSON.stringify({
        type: "discovery",
        deviceId: state.deviceId,
        deviceName: state.deviceName,
        wsPort: state.wsPort,
      }),
    );

    const targets = ["255.255.255.255", "127.0.0.1"];

    for (const target of targets) {
      socket.send(msg, 0, msg.length, DISCOVERY_PORT, target, (err) => {
        if (err) console.log(`Broadcast error (${target}):`, err.message);
      });
    }
  };

  socket.on("message", (data: Buffer, rinfo) => {
    try {
      const msg = JSON.parse(data.toString());
      if (msg.type !== "discovery") return;
      if (msg.deviceId === state.deviceId) return; // it's us

      const peer: Peer = {
        deviceId: msg.deviceId,
        deviceName: msg.deviceName,
        ip: rinfo.address,
        wsPort: msg.wsPort,
        lastSeen: Date.now(),
      };

      const isNew = state.addOrUpdatePeer(peer);
      if (isNew) {
        console.log(
          `[discovery] New peer: ${peer.deviceName} (${peer.ip}:${peer.wsPort})`,
        );
        onNewPeer?.(peer);
      }
    } catch {
      console.log("malformed data: ", rinfo);
      // ignore malformed packets (other apps might udp on the same port)
    }
  });

  socket.bind(DISCOVERY_PORT, () => {
    socket.setBroadcast(true);
    console.log(`[discovery] Listening on port ${DISCOVERY_PORT}`);
    broadcast(); // shout immediately, don't wait for the first interval
  });

  const broadcastTimer = setInterval(broadcast, BROADCAST_MS);

  // cleanup stale peers every broadcast cycle
  const cleanupTimer = setInterval(() => {
    const removed = state.removeStalePeers(TIMEOUT_MS);
    for (const id of removed) {
      console.log(`[discovery] Peer ${id} went offline`);
      onPeerLost?.(id);
    }
  }, BROADCAST_MS);

  return {
    stop() {
      clearInterval(broadcastTimer);
      clearInterval(cleanupTimer);
      socket.close();
    },
    rebroadcast() {
      broadcast();
    },
  };
}
