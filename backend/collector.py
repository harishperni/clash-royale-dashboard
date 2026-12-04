import os
import json
import hashlib
import requests

from pathlib import Path
from datetime import datetime
from urllib.parse import quote
from dotenv import load_dotenv
from database import get_connection, initialize_database

load_dotenv(Path(__file__).resolve().parent / ".env")

API_KEY = os.getenv("CLASH_API_KEY")
PLAYER_TAG = os.getenv("PLAYER_TAG", "").strip().upper()
BASE_URL = os.getenv("CLASH_API_BASE_URL", "").rstrip("/")

if not API_KEY or not PLAYER_TAG or not BASE_URL:
    raise ValueError("Missing API configuration in .env")

headers = {
    "Authorization": f"Bearer {API_KEY}",
    "Accept": "application/json"
}


def fetch_battles():
    encoded_tag = quote(PLAYER_TAG, safe="")

    response = requests.get(
        f"{BASE_URL}/players/{encoded_tag}/battlelog",
        headers=headers,
        timeout=30
    )

    response.raise_for_status()
    return response.json()


def generate_battle_id(battle):
    players = sorted(
        p["tag"]
        for p in battle["team"] + battle["opponent"]
    )

    value = battle["battleTime"] + "|" + "|".join(players)

    return hashlib.sha256(value.encode()).hexdigest()


def collect_battles():
    initialize_database()
    battles = fetch_battles()

    conn = get_connection()

    new_battles = 0
    duplicates = 0
    skipped = 0

    for battle in battles:

        team = battle.get("team", [])
        opponents = battle.get("opponent", [])

        # Only collect 2v2 battles
        if len(team) != 2 or len(opponents) != 2:
            skipped += 1
            continue

        me = next(
            (p for p in team if p["tag"] == PLAYER_TAG),
            None
        )

        teammate = next(
            (p for p in team if p["tag"] != PLAYER_TAG),
            None
        )

        if not me or not teammate:
            skipped += 1
            continue

        team_crowns = me["crowns"]
        opponent_crowns = opponents[0]["crowns"]

        if team_crowns > opponent_crowns:
            result = "WIN"
        elif team_crowns < opponent_crowns:
            result = "LOSS"
        else:
            result = "DRAW"

        battle_id = generate_battle_id(battle)

        battle_time = datetime.strptime(
            battle["battleTime"],
            "%Y%m%dT%H%M%S.%fZ"
        ).isoformat() + "Z"

        cursor = conn.execute("""
            INSERT OR IGNORE INTO battles (
                battle_id,
                battle_time,
                player_tag,
                player_name,
                teammate_tag,
                teammate_name,
                result,
                team_crowns,
                opponent_crowns,
                game_mode,
                my_deck,
                teammate_deck,
                opponents,
                raw_data
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            battle_id,
            battle_time,
            me["tag"],
            me["name"],
            teammate["tag"],
            teammate["name"],
            result,
            team_crowns,
            opponent_crowns,
            battle.get("gameMode", {}).get("name", "Unknown"),
            json.dumps(me.get("cards", [])),
            json.dumps(teammate.get("cards", [])),
            json.dumps(opponents),
            json.dumps(battle)
        ))

        if cursor.rowcount == 1:
            new_battles += 1
        else:
            duplicates += 1

        conn.execute("""
            INSERT INTO friends (player_tag, player_name)
            VALUES (?, ?)
            ON CONFLICT(player_tag) DO UPDATE SET
                player_name = excluded.player_name
        """, (
            teammate["tag"],
            teammate["name"]
        ))

    conn.commit()

    total = conn.execute(
        "SELECT COUNT(*) FROM battles"
    ).fetchone()[0]

    conn.close()

    print("\n----- Collection Summary -----")
    print("API battles retrieved:", len(battles))
    print("New 2v2 battles saved:", new_battles)
    print("Duplicate battles skipped:", duplicates)
    print("Other battles skipped:", skipped)
    print("Total stored 2v2 battles:", total)


if __name__ == "__main__":
    collect_battles()
