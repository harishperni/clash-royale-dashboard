import json
from pathlib import Path
from datetime import datetime, timezone
from contextlib import closing

from database import get_connection, initialize_database

initialize_database()

with closing(get_connection()) as conn:
    rows = conn.execute("""
        SELECT
            battle_id,
            battle_time,
            teammate_tag,
            teammate_name,
            result,
            team_crowns,
            opponent_crowns,
            game_mode,
            my_deck,
            teammate_deck,
            opponents
        FROM battles
        ORDER BY battle_time DESC, battle_id DESC
    """).fetchall()

    battles = []

    for row in rows:
        battle = dict(row)

        for field in ["my_deck", "teammate_deck", "opponents"]:
            battle[field] = json.loads(battle[field] or "[]")

        battles.append(battle)

    friends = [
        dict(row) for row in conn.execute("""
            SELECT player_tag, player_name,
                   custom_name, is_favorite
            FROM friends
        """).fetchall()
    ]

output = {
    "updated_at": datetime.now(timezone.utc).isoformat(),
    "battles": battles,
    "friends": friends
}

output_path = (
    Path(__file__).resolve().parent.parent
    / "frontend"
    / "public"
    / "battle-data.json"
)

output_path.parent.mkdir(parents=True, exist_ok=True)

with open(output_path, "w", encoding="utf-8") as file:
    json.dump(output, file, ensure_ascii=False)

print(f"Exported {len(battles)} battles.")
print(f"Exported {len(friends)} teammates.")
print(f"File created: {output_path}")
