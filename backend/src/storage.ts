import Database from "better-sqlite3";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";

let db: Database.Database;

export function initDb() {
  const dbPath = path.join(os.homedir(), ".config", "device2device", "d2d.db");
  const dbDir = path.dirname(dbPath);

  fs.mkdirSync(dbDir, { recursive: true });

  db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS contacts (
      device_id TEXT PRIMARY KEY,
      device_name TEXT NOT NULL,
      last_seen INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      peer_id TEXT NOT NULL,
      content TEXT NOT NULL,
      direction TEXT NOT NULL CHECK(direction IN ('sent', 'received')),
      timestamp INTEGER NOT NULL,
      FOREIGN KEY (peer_id) REFERENCES contacts(device_id)
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

export function saveContact(deviceId: string, deviceName: string, lastSeen: number) {
  db.prepare(`
    INSERT INTO contacts (device_id, device_name, last_seen) VALUES (?, ?, ?)
    ON CONFLICT(device_id) DO UPDATE SET device_name = excluded.device_name, last_seen = excluded.last_seen
  `).run(deviceId, deviceName, lastSeen);
}

export function saveMessage(peerId: string, peerName: string, content: string, direction: "sent" | "received", timestamp: number) {
  db.prepare(`
    INSERT INTO contacts (device_id, device_name, last_seen) VALUES (?, ?, ?)
    ON CONFLICT(device_id) DO UPDATE SET device_name = excluded.device_name, last_seen = excluded.last_seen
  `).run(peerId, peerName, timestamp);

  db.prepare("INSERT INTO messages (peer_id, content, direction, timestamp) VALUES (?, ?, ?, ?)")
    .run(peerId, content, direction, timestamp);
}

export function getMessages(peerId: string, limit = 100) {
  return db.prepare(
    "SELECT id, peer_id as peerId, content, direction, timestamp FROM messages WHERE peer_id = ? ORDER BY timestamp ASC LIMIT ?"
  ).all(peerId, limit);
}

export function getSetting(key: string, defaultValue = ""): string {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value ?? defaultValue;
}

export function setSetting(key: string, value: string) {
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").run(key, value);
}

export function getContacts() {
  return db.prepare("SELECT device_id, device_name, last_seen FROM contacts").all();
}
