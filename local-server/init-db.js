/**
 * Local SQLite Database Initializer for Tremble
 * Stores ALL mutable data inside ./data/ so you can easily track or delete it.
 */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, 'data');
const DB_DIR = path.join(DATA_DIR, 'db');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads', 'photos');
const MEDIA_BLOBS_DIR = path.join(DATA_DIR, 'media', 'blobs');
const LOGS_DIR = path.join(DATA_DIR, 'logs');
const DB_PATH = path.join(DB_DIR, 'tremble.sqlite');

function ensureDirectories() {
    for (const dir of [DATA_DIR, DB_DIR, UPLOADS_DIR, MEDIA_BLOBS_DIR, LOGS_DIR]) {
        fs.mkdirSync(dir, { recursive: true });
    }
}

function initDatabase() {
    ensureDirectories();
    const db = new DatabaseSync(DB_PATH);
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA foreign_keys = ON;');

    db.exec(`
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            username TEXT UNIQUE NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            full_name TEXT,
            bio TEXT,
            age INTEGER,
            interests TEXT DEFAULT '[]',
            photos TEXT DEFAULT '[]',
            profile_photo TEXT,
            followers_count INTEGER DEFAULT 0,
            following_count INTEGER DEFAULT 0,
            posts_count INTEGER DEFAULT 0,
            vibes TEXT DEFAULT '[]',
            badges TEXT DEFAULT '[]',
            curiosity_score INTEGER DEFAULT 100,
            last_active TEXT,
            created_at TEXT,
            updated_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_users_username ON users (username);
        CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);

        CREATE TABLE IF NOT EXISTS posts (
            id TEXT PRIMARY KEY,
            user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            caption TEXT,
            media_url TEXT NOT NULL,
            thumbnail_url TEXT,
            media_type TEXT DEFAULT 'image',
            location TEXT,
            likes_count INTEGER DEFAULT 0,
            comments_count INTEGER DEFAULT 0,
            created_at TEXT,
            updated_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_posts_user_id ON posts (user_id);
        CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts (created_at DESC);

        CREATE TABLE IF NOT EXISTS post_likes (
            post_id TEXT REFERENCES posts(id) ON DELETE CASCADE,
            user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            created_at TEXT,
            PRIMARY KEY (post_id, user_id)
        );

        CREATE TABLE IF NOT EXISTS connections (
            follower_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            following_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            status TEXT DEFAULT 'accepted',
            created_at TEXT,
            PRIMARY KEY (follower_id, following_id)
        );
        CREATE INDEX IF NOT EXISTS idx_connections_follower ON connections (follower_id);
        CREATE INDEX IF NOT EXISTS idx_connections_following ON connections (following_id);

        CREATE TABLE IF NOT EXISTS matches (
            id TEXT PRIMARY KEY,
            user1_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            user2_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            status TEXT DEFAULT 'pending',
            compatibility_score INTEGER,
            matched_at TEXT,
            created_at TEXT,
            UNIQUE (user1_id, user2_id)
        );

        CREATE TABLE IF NOT EXISTS glimpses (
            id TEXT PRIMARY KEY,
            user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            media_url TEXT,
            photo_url TEXT,
            thumbnail_url TEXT,
            caption TEXT,
            mood TEXT DEFAULT 'vibing',
            location TEXT,
            music_track TEXT,
            tags TEXT DEFAULT '[]',
            is_active INTEGER DEFAULT 1,
            views INTEGER DEFAULT 0,
            likes INTEGER DEFAULT 0,
            trembles INTEGER DEFAULT 0,
            comments INTEGER DEFAULT 0,
            created_at TEXT,
            expires_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_glimpses_user_id ON glimpses (user_id);
        CREATE INDEX IF NOT EXISTS idx_glimpses_created_at ON glimpses (created_at DESC);

        CREATE TABLE IF NOT EXISTS glimpse_interactions (
            id TEXT PRIMARY KEY,
            glimpse_id TEXT REFERENCES glimpses(id) ON DELETE CASCADE,
            user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            type TEXT,
            interaction_type TEXT,
            created_at TEXT
        );

        CREATE TABLE IF NOT EXISTS glimpse_comments (
            id TEXT PRIMARY KEY,
            glimpse_id TEXT REFERENCES glimpses(id) ON DELETE CASCADE,
            user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            content TEXT NOT NULL,
            created_at TEXT
        );

        CREATE TABLE IF NOT EXISTS notifications (
            id TEXT PRIMARY KEY,
            user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            sender_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            type TEXT NOT NULL,
            content TEXT,
            related_id TEXT,
            is_read INTEGER DEFAULT 0,
            created_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications (user_id);

        CREATE TABLE IF NOT EXISTS engagements (
            id TEXT PRIMARY KEY,
            user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            content_id TEXT NOT NULL,
            content_type TEXT NOT NULL,
            action_type TEXT NOT NULL,
            duration INTEGER,
            created_at TEXT
        );

        CREATE TABLE IF NOT EXISTS messages (
            id TEXT PRIMARY KEY,
            sender_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            receiver_id TEXT REFERENCES users(id) ON DELETE CASCADE,
            match_id TEXT REFERENCES matches(id) ON DELETE CASCADE,
            content TEXT NOT NULL,
            media_url TEXT,
            is_read INTEGER DEFAULT 0,
            created_at TEXT,
            updated_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_messages_sender_receiver ON messages (sender_id, receiver_id);
        CREATE INDEX IF NOT EXISTS idx_messages_match_id ON messages (match_id);
        CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages (created_at DESC);

        -- Meta/Haystack-inspired content-addressed media catalog
        CREATE TABLE IF NOT EXISTS media_assets (
            hash TEXT PRIMARY KEY,
            mime_type TEXT NOT NULL,
            width INTEGER,
            height INTEGER,
            original_size INTEGER NOT NULL,
            stored_size INTEGER NOT NULL,
            variants_json TEXT NOT NULL,
            ref_count INTEGER DEFAULT 1,
            created_at TEXT,
            last_accessed_at TEXT
        );

        -- Maps controller filenames (e.g. post_123.webp) -> canonical SHA-256 hash
        CREATE TABLE IF NOT EXISTS media_aliases (
            alias TEXT PRIMARY KEY,
            hash TEXT NOT NULL REFERENCES media_assets(hash) ON DELETE CASCADE,
            bucket TEXT NOT NULL,
            created_at TEXT
        );

        CREATE TABLE IF NOT EXISTS typing_status (
            sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            receiver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (sender_id, receiver_id)
        );
    `);

    return db;
}

if (require.main === module) {
    const db = initDatabase();
    const tables = db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .all()
        .map((r) => r.name);
    console.log('[LOCAL-DB] Initialized SQLite database at:', DB_PATH);
    console.log('[LOCAL-DB] Tables:', tables.join(', '));
    console.log('[LOCAL-DB] Uploads dir:', UPLOADS_DIR);
    console.log('[LOCAL-DB] Logs dir:', LOGS_DIR);
    db.close();
}

module.exports = {
    DATA_DIR,
    DB_DIR,
    DB_PATH,
    UPLOADS_DIR,
    MEDIA_BLOBS_DIR,
    LOGS_DIR,
    ensureDirectories,
    initDatabase,
};
