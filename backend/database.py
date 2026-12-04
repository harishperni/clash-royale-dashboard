import sqlite3
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent / "data"
DATA_DIR.mkdir(exist_ok=True)

DB_PATH = DATA_DIR / "clash_royale.db"


def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def initialize_database():
    conn = get_connection()

    conn.executescript("""
        CREATE TABLE IF NOT EXISTS battles (
            battle_id TEXT PRIMARY KEY,
            battle_time TEXT NOT NULL,
            player_tag TEXT NOT NULL,
            player_name TEXT,
            teammate_tag TEXT NOT NULL,
            teammate_name TEXT,
            result TEXT NOT NULL,
            team_crowns INTEGER,
            opponent_crowns INTEGER,
            game_mode TEXT,
            my_deck TEXT,
            teammate_deck TEXT,
            opponents TEXT,
            raw_data TEXT
        );

        CREATE TABLE IF NOT EXISTS friends (
            player_tag TEXT PRIMARY KEY,
            player_name TEXT,
            custom_name TEXT,
            is_favorite INTEGER DEFAULT 0
        );

        CREATE INDEX IF NOT EXISTS idx_teammate
        ON battles(teammate_tag);

        CREATE INDEX IF NOT EXISTS idx_battle_time
        ON battles(battle_time);

        CREATE INDEX IF NOT EXISTS idx_result
        ON battles(result);
    """)

    conn.commit()
    conn.close()

    print("Database initialized successfully.")


if __name__ == "__main__":
    initialize_database()
