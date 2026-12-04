import json
import logging

from contextlib import asynccontextmanager, closing
from threading import Lock

from fastapi import FastAPI, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from apscheduler.schedulers.background import BackgroundScheduler

from database import get_connection, initialize_database
from collector import collect_battles

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

scheduler = BackgroundScheduler()
collection_lock = Lock()


# Automatically collect battles
def refresh_battles():
    with collection_lock:
        collect_battles()


def scheduled_refresh():
    try:
        refresh_battles()
    except Exception:
        logger.exception("Battle collection failed")


@asynccontextmanager
async def lifespan(app: FastAPI):
    initialize_database()

    scheduled_refresh()

    scheduler.add_job(
        scheduled_refresh,
        "interval",
        minutes=5,
        id="battle_collector",
        max_instances=1,
        coalesce=True
    )

    scheduler.start()

    yield

    scheduler.shutdown(wait=True)


app = FastAPI(
    title="Clash Royale 2v2 Analytics",
    lifespan=lifespan
)


# Allow React frontend to access the backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Shared filters for all dashboard endpoints
def build_filters(teammate=None, start_date=None, end_date=None):
    conditions = []
    params = []

    if teammate and teammate != "all":
        conditions.append("teammate_tag = ?")
        params.append(teammate.upper())

    if start_date:
        conditions.append("date(battle_time) >= date(?)")
        params.append(start_date)

    if end_date:
        conditions.append("date(battle_time) <= date(?)")
        params.append(end_date)

    where = (
        " WHERE " + " AND ".join(conditions)
        if conditions else ""
    )

    return where, params


@app.get("/")
def home():
    return {"message": "Clash Royale Analytics API"}


@app.get("/api/health")
def health():
    return {
        "status": "running",
        "automatic_collection": scheduler.running,
        "collection_interval_minutes": 5
    }


# Overall dashboard statistics
@app.get("/api/stats")
def get_stats(
    teammate: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None
):
    where, params = build_filters(
        teammate, start_date, end_date
    )

    with closing(get_connection()) as conn:
        row = conn.execute(f"""
            SELECT
                COUNT(*) AS total_games,
                COALESCE(SUM(result = 'WIN'), 0) AS wins,
                COALESCE(SUM(result = 'LOSS'), 0) AS losses,
                COALESCE(SUM(result = 'DRAW'), 0) AS draws,
                COALESCE(AVG(team_crowns), 0) AS avg_crowns,
                COALESCE(AVG(opponent_crowns), 0)
                    AS avg_opponent_crowns,
                COALESCE(SUM(
                    team_crowns = 3 AND result = 'WIN'
                ), 0) AS three_crown_wins
            FROM battles
            {where}
        """, params).fetchone()

        results = conn.execute(f"""
            SELECT result FROM battles
            {where}
            ORDER BY battle_time ASC, battle_id ASC
        """, params).fetchall()

    stats = dict(row)

    stats["win_rate"] = round(
        stats["wins"] / stats["total_games"] * 100, 2
    ) if stats["total_games"] else 0

    stats["avg_crowns"] = round(stats["avg_crowns"], 2)

    stats["avg_opponent_crowns"] = round(
        stats["avg_opponent_crowns"], 2
    )

    win_streak = 0
    loss_streak = 0
    longest_win_streak = 0
    longest_loss_streak = 0

    for battle in results:
        if battle["result"] == "WIN":
            win_streak += 1
            loss_streak = 0

        elif battle["result"] == "LOSS":
            loss_streak += 1
            win_streak = 0

        else:
            win_streak = 0
            loss_streak = 0

        longest_win_streak = max(
            longest_win_streak, win_streak
        )

        longest_loss_streak = max(
            longest_loss_streak, loss_streak
        )

    stats["longest_win_streak"] = longest_win_streak
    stats["longest_loss_streak"] = longest_loss_streak
    stats["current_win_streak"] = win_streak
    stats["current_loss_streak"] = loss_streak

    return stats


# Teammate list
@app.get("/api/friends")
def get_friends():
    with closing(get_connection()) as conn:
        rows = conn.execute("""
            SELECT
                f.player_tag,
                f.player_name,
                f.custom_name,
                f.is_favorite,
                COUNT(b.battle_id) AS games,
                COALESCE(SUM(b.result = 'WIN'), 0) AS wins,
                COALESCE(SUM(b.result = 'LOSS'), 0) AS losses,
                ROUND(
                    100.0 * SUM(b.result = 'WIN')
                    / NULLIF(COUNT(b.battle_id), 0), 2
                ) AS win_rate
            FROM friends f
            LEFT JOIN battles b
                ON f.player_tag = b.teammate_tag
            GROUP BY f.player_tag
            ORDER BY f.is_favorite DESC, games DESC
        """).fetchall()

    return [dict(row) for row in rows]


# Battle history
@app.get("/api/battles")
def get_battles(
    teammate: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    limit: int = Query(100, ge=1, le=1000),
    offset: int = Query(0, ge=0)
):
    where, params = build_filters(
        teammate, start_date, end_date
    )

    with closing(get_connection()) as conn:
        rows = conn.execute(f"""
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
            {where}
            ORDER BY battle_time DESC, battle_id DESC
            LIMIT ? OFFSET ?
        """, params + [limit, offset]).fetchall()

    battles = []

    for row in rows:
        battle = dict(row)

        for field in [
            "my_deck",
            "teammate_deck",
            "opponents"
        ]:
            battle[field] = json.loads(
                battle[field] or "[]"
            )

        battles.append(battle)

    return battles


# Card performance
@app.get("/api/cards")
def get_cards(
    teammate: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    deck_owner: str = Query(
        "me", pattern="^(me|teammate)$"
    )
):
    where, params = build_filters(
        teammate, start_date, end_date
    )

    deck_field = (
        "teammate_deck"
        if deck_owner == "teammate"
        else "my_deck"
    )

    with closing(get_connection()) as conn:
        rows = conn.execute(f"""
            SELECT {deck_field} AS deck, result
            FROM battles
            {where}
        """, params).fetchall()

    cards = {}

    for row in rows:
        deck = json.loads(row["deck"] or "[]")

        for card in deck:
            card_id = card["id"]

            if card_id not in cards:
                cards[card_id] = {
                    "id": card_id,
                    "name": card["name"],
                    "icon": card.get(
                        "iconUrls", {}
                    ).get("medium"),
                    "elixir": card.get("elixirCost"),
                    "games": 0,
                    "wins": 0,
                    "losses": 0,
                    "draws": 0
                }

            stats = cards[card_id]
            stats["games"] += 1

            if row["result"] == "WIN":
                stats["wins"] += 1
            elif row["result"] == "LOSS":
                stats["losses"] += 1
            else:
                stats["draws"] += 1

    for card in cards.values():
        card["win_rate"] = round(
            card["wins"] / card["games"] * 100, 2
        )

        card["usage_rate"] = round(
            card["games"] / len(rows) * 100, 2
        )

    return sorted(
        cards.values(),
        key=lambda card: card["games"],
        reverse=True
    )


# Daily performance trends
@app.get("/api/trends")
def get_trends(
    teammate: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None
):
    where, params = build_filters(
        teammate, start_date, end_date
    )

    with closing(get_connection()) as conn:
        rows = conn.execute(f"""
            SELECT
                date(battle_time) AS date,
                COUNT(*) AS games,
                SUM(result = 'WIN') AS wins,
                SUM(result = 'LOSS') AS losses,
                SUM(result = 'DRAW') AS draws,
                ROUND(
                    100.0 * SUM(result = 'WIN')
                    / COUNT(*), 2
                ) AS win_rate
            FROM battles
            {where}
            GROUP BY date(battle_time)
            ORDER BY date ASC
        """, params).fetchall()

    return [dict(row) for row in rows]


# Manual refresh button
@app.post("/api/refresh")
def manual_refresh():
    try:
        refresh_battles()

        return {
            "status": "success",
            "message": "Battle history refreshed"
        }

    except Exception:
        logger.exception("Manual refresh failed")

        raise HTTPException(
            status_code=502,
            detail="Unable to collect battles"
        )
