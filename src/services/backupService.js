import fs from "node:fs";
import path from "node:path";
import cron from "node-cron";
import { db } from "../database/db.js";

const BACKUP_DIR = path.resolve("data/backups");
const RETENTION_DAYS = 7;

export async function runDatabaseBackup() {
  try {
    if (!fs.existsSync(BACKUP_DIR)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }
    const dateStamp = new Date().toISOString().slice(0, 10);
    const targetFile = path.join(BACKUP_DIR, "mopab-" + dateStamp + ".sqlite");
    await db.backup(targetFile);
    console.log("Backup SQLite concluido: " + targetFile);

    const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000;
    for (const file of fs.readdirSync(BACKUP_DIR)) {
      if (!file.endsWith(".sqlite")) continue;
      const fullPath = path.join(BACKUP_DIR, file);
      if (fs.statSync(fullPath).mtimeMs < cutoff) {
        fs.unlinkSync(fullPath);
      }
    }
  } catch (err) {
    console.error("Erro ao criar backup SQLite:", err.message);
  }
}

export function startBackupScheduler() {
  cron.schedule("0 4 * * *", () => { runDatabaseBackup(); }, { timezone: "Europe/Lisbon" });
  console.log("Backup diario automatico do SQLite agendado (04:00 Lisboa).");
}
