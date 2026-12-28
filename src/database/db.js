import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve('data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

export const db = new Database(path.join(dataDir, 'bot.sqlite'));

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS guild_config (
    guild_id TEXT PRIMARY KEY,
    brand_color TEXT DEFAULT '#9146FF',
    staff_role_id TEXT,
    freebies_channel_id TEXT,
    suggestions_channel_id TEXT,
    logs_channel_id TEXT
  );

  CREATE TABLE IF NOT EXISTS polls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT,
    title TEXT NOT NULL,
    created_by TEXT NOT NULL,
    ends_at INTEGER NOT NULL,
    max_votes INTEGER DEFAULT 0,
    status TEXT DEFAULT 'ACTIVE',
    created_at INTEGER DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS poll_options (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    poll_id INTEGER NOT NULL,
    slot_index INTEGER NOT NULL,
    game_name TEXT NOT NULL,
    platform TEXT NOT NULL,
    external_id TEXT,
    store_url TEXT,
    image_url TEXT,
    FOREIGN KEY (poll_id) REFERENCES polls(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS poll_votes (
    poll_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    option_id INTEGER NOT NULL,
    voted_at INTEGER DEFAULT (unixepoch()),
    PRIMARY KEY (poll_id, user_id, option_id),
    FOREIGN KEY (poll_id) REFERENCES polls(id) ON DELETE CASCADE,
    FOREIGN KEY (option_id) REFERENCES poll_options(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS message_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    name TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    updated_at INTEGER DEFAULT (unixepoch()),
    UNIQUE(guild_id, name)
  );

  CREATE TABLE IF NOT EXISTS game_suggestions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    game_name TEXT NOT NULL,
    platform TEXT NOT NULL,
    external_id TEXT,
    store_url TEXT,
    image_url TEXT,
    note TEXT,
    reviewed_by TEXT,
    status TEXT DEFAULT 'PENDING',
    created_at INTEGER DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS user_steam_links (
    user_id TEXT PRIMARY KEY,
    steam_id TEXT NOT NULL,
    persona_name TEXT,
    profile_url TEXT,
    linked_at INTEGER DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS user_epic_games (
    user_id TEXT NOT NULL,
    game_key TEXT NOT NULL,
    game_name TEXT NOT NULL,
    external_id TEXT,
    store_url TEXT,
    image_url TEXT,
    added_at INTEGER DEFAULT (unixepoch()),
    PRIMARY KEY (user_id, game_key)
  );
`);

// Migrações automáticas seguras
const pollCols = db.prepare('PRAGMA table_info(polls)').all();
if (!pollCols.some((c) => c.name === 'max_votes')) {
  db.exec('ALTER TABLE polls ADD COLUMN max_votes INTEGER DEFAULT 0');
}

const voteCols = db.prepare('PRAGMA table_info(poll_votes)').all();
if (voteCols.filter((c) => c.pk > 0).length < 3) {
  db.transaction(() => {
    db.exec(`
      CREATE TABLE poll_votes_new (
        poll_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        option_id INTEGER NOT NULL,
        voted_at INTEGER DEFAULT (unixepoch()),
        PRIMARY KEY (poll_id, user_id, option_id),
        FOREIGN KEY (poll_id) REFERENCES polls(id) ON DELETE CASCADE,
        FOREIGN KEY (option_id) REFERENCES poll_options(id) ON DELETE CASCADE
      );
      INSERT OR IGNORE INTO poll_votes_new (poll_id, user_id, option_id, voted_at)
        SELECT poll_id, user_id, option_id, voted_at FROM poll_votes;
      DROP TABLE poll_votes;
      ALTER TABLE poll_votes_new RENAME TO poll_votes;
    `);
  })();
}

const sugCols = db.prepare('PRAGMA table_info(game_suggestions)').all();
if (!sugCols.some((c) => c.name === 'external_id')) {
  db.exec('ALTER TABLE game_suggestions ADD COLUMN external_id TEXT');
}
if (!sugCols.some((c) => c.name === 'note')) {
  db.exec('ALTER TABLE game_suggestions ADD COLUMN note TEXT');
}
if (!sugCols.some((c) => c.name === 'reviewed_by')) {
  db.exec('ALTER TABLE game_suggestions ADD COLUMN reviewed_by TEXT');
}