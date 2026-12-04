import os
import requests
from dotenv import load_dotenv
from urllib.parse import quote

load_dotenv()

API_KEY = os.getenv("CLASH_API_KEY")
PLAYER_TAG = os.getenv("PLAYER_TAG")
BASE_URL = os.getenv("CLASH_API_BASE_URL")

headers = {
    "Authorization": f"Bearer {API_KEY}",
    "Accept": "application/json"
}

encoded_tag = quote(PLAYER_TAG, safe="")

# Get player information
response = requests.get(
    f"{BASE_URL}/players/{encoded_tag}",
    headers=headers,
    timeout=30
)

if response.status_code != 200:
    print("API Error:", response.status_code)
    print(response.text)
    exit()

player = response.json()

print("\nPlayer:", player["name"])
print("Player Tag:", player["tag"])
print("Trophies:", player.get("trophies"))

# Get recent battle history
response = requests.get(
    f"{BASE_URL}/players/{encoded_tag}/battlelog",
    headers=headers,
    timeout=30
)

response.raise_for_status()
battles = response.json()

# Filter only 2v2 battles
battles_2v2 = [
    battle for battle in battles
    if len(battle.get("team", [])) == 2
    and len(battle.get("opponent", [])) == 2
]

print("\nTotal recent battles:", len(battles))
print("2v2 battles:", len(battles_2v2))

for battle in battles_2v2:
    team = battle["team"]
    opponents = battle["opponent"]

    teammate = next(
        p for p in team
        if p["tag"] != PLAYER_TAG.upper()
    )

    our_crowns = team[0]["crowns"]
    opponent_crowns = opponents[0]["crowns"]

    if our_crowns > opponent_crowns:
        result = "WIN"
    elif our_crowns < opponent_crowns:
        result = "LOSS"
    else:
        result = "DRAW"

    print("----------------------------")
    print("Date:", battle["battleTime"])
    print("Teammate:", teammate["name"])
    print("Teammate Tag:", teammate["tag"])
    print("Result:", result)
    print("Score:", our_crowns, "-", opponent_crowns)
