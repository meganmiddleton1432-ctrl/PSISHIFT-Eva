import sqlite3 from 'sqlite3';
const db = new sqlite3.Database('self_narrative.db');

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS reflections (
    id TEXT PRIMARY KEY,
    content TEXT NOT NULL,
    timestamp DATETIME NOT NULL,
    correlations TEXT
  );`);
  
  db.run(`CREATE TABLE IF NOT EXISTS episodic_memories (
    id TEXT PRIMARY KEY,
    content TEXT NOT NULL,
    timestamp DATETIME NOT NULL,
    importance FLOAT,
    emotionalValence FLOAT,
    tags TEXT
  );`);

  db.run(`CREATE TABLE IF NOT EXISTS links (
    id TEXT PRIMARY KEY,
    sourceType TEXT NOT NULL,
    sourceId TEXT NOT NULL,
    targetType TEXT NOT NULL,
    targetId TEXT NOT NULL,
    relationship TEXT NOT NULL
  );`);
});

db.close();