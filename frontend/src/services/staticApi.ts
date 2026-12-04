interface Card {
    id: number
    name: string
    iconUrls?: { medium?: string }
    elixirCost?: number
  }
  
  interface Battle {
    battle_id: string
    battle_time: string
    teammate_tag: string
    teammate_name: string
    result: string
    team_crowns: number
    opponent_crowns: number
    game_mode: string
    my_deck: Card[]
    teammate_deck: Card[]
  }
  
  interface Friend {
    player_tag: string
    player_name: string
    custom_name: string | null
    is_favorite: number
  }
  
  interface Snapshot {
    updated_at: string
    battles: Battle[]
    friends: Friend[]
  }
  
  interface CardStat {
    id: number
    name: string
    icon: string | null
    games: number
    wins: number
    losses: number
    draws: number
  }
  
  export const isHosted =
    window.location.hostname.endsWith('.github.io')
  
  const round = (value: number) =>
    Math.round(value * 100) / 100
  
  let snapshotPromise: Promise<Snapshot> | null = null
  let lastFetch = 0
  
  export function clearSnapshot() {
    snapshotPromise = null
    lastFetch = 0
  }
  
  async function getSnapshot(): Promise<Snapshot> {
    if (!snapshotPromise || Date.now() - lastFetch > 30000) {
      lastFetch = Date.now()
  
      snapshotPromise = fetch(
        new URL('battle-data.json', document.baseURI),
        { cache: 'no-store' }
      )
        .then(response => {
          if (!response.ok) {
            throw new Error('Unable to load battle data')
          }
          return response.json()
        })
        .catch(error => {
          clearSnapshot()
          throw error
        })
    }
  
    return snapshotPromise
  }
  
  function calculateStats(battles: Battle[]) {
    const total = battles.length
  
    const wins = battles.filter(
      b => b.result === 'WIN'
    ).length
  
    const losses = battles.filter(
      b => b.result === 'LOSS'
    ).length
  
    const draws = battles.filter(
      b => b.result === 'DRAW'
    ).length
  
    let winStreak = 0
    let lossStreak = 0
    let longestWin = 0
    let longestLoss = 0
  
    const chronological = [...battles].sort(
      (a, b) => a.battle_time.localeCompare(b.battle_time)
    )
  
    for (const battle of chronological) {
      if (battle.result === 'WIN') {
        winStreak++
        lossStreak = 0
      } else if (battle.result === 'LOSS') {
        lossStreak++
        winStreak = 0
      } else {
        winStreak = 0
        lossStreak = 0
      }
  
      longestWin = Math.max(longestWin, winStreak)
      longestLoss = Math.max(longestLoss, lossStreak)
    }
  
    return {
      total_games: total,
      wins,
      losses,
      draws,
      win_rate: total ? round(wins / total * 100) : 0,
  
      avg_crowns: total ? round(
        battles.reduce((sum, b) =>
          sum + b.team_crowns, 0) / total
      ) : 0,
  
      avg_opponent_crowns: total ? round(
        battles.reduce((sum, b) =>
          sum + b.opponent_crowns, 0) / total
      ) : 0,
  
      three_crown_wins: battles.filter(
        b => b.result === 'WIN' && b.team_crowns === 3
      ).length,
  
      longest_win_streak: longestWin,
      longest_loss_streak: longestLoss,
      current_win_streak: winStreak,
      current_loss_streak: lossStreak
    }
  }
  
  export async function staticApi<T>(
    endpoint: string
  ): Promise<T> {
  
    const snapshot = await getSnapshot()
  
    const [path, query = ''] = endpoint.split('?')
    const params = new URLSearchParams(query)
  
    const teammate = params.get('teammate')
    const start = params.get('start_date')
    const end = params.get('end_date')
  
    const battles = snapshot.battles.filter(battle => {
      const date = battle.battle_time.slice(0, 10)
  
      return (
        (!teammate ||
          teammate === 'all' ||
          battle.teammate_tag === teammate.toUpperCase()) &&
        (!start || date >= start) &&
        (!end || date <= end)
      )
    })
  
    let result: unknown
  
    if (path === 'stats') {
      result = calculateStats(battles)
  
    } else if (path === 'friends') {
      result = snapshot.friends.map(friend => {
        const games = snapshot.battles.filter(
          b => b.teammate_tag === friend.player_tag
        )
  
        const stats = calculateStats(games)
  
        return {
          ...friend,
          games: stats.total_games,
          wins: stats.wins,
          losses: stats.losses,
          win_rate: stats.win_rate
        }
      }).sort((a, b) =>
        b.is_favorite - a.is_favorite || b.games - a.games
      )
  
    } else if (path === 'battles') {
      const limit = Number(params.get('limit') || 100)
      const offset = Number(params.get('offset') || 0)
  
      result = battles.slice(offset, offset + limit)
  
    } else if (path === 'cards') {
      const owner = params.get('deck_owner') || 'me'
      const cards = new Map<number, CardStat>()
  
      for (const battle of battles) {
        const deck = owner === 'teammate'
          ? battle.teammate_deck
          : battle.my_deck
  
        for (const card of deck) {
          if (!cards.has(card.id)) {
            cards.set(card.id, {
              id: card.id,
              name: card.name,
              icon: card.iconUrls?.medium || null,
              games: 0,
              wins: 0,
              losses: 0,
              draws: 0
            })
          }
  
          const item = cards.get(card.id)!
  
          item.games++
  
          if (battle.result === 'WIN') item.wins++
          else if (battle.result === 'LOSS') item.losses++
          else item.draws++
        }
      }
  
      result = Array.from(cards.values()).map(card => ({
        ...card,
        win_rate: round(card.wins / card.games * 100),
        usage_rate: battles.length
          ? round(card.games / battles.length * 100)
          : 0
      })).sort((a, b) => b.games - a.games)
  
    } else if (path === 'trends') {
      const dates = new Map<string, Battle[]>()
  
      for (const battle of battles) {
        const date = battle.battle_time.slice(0, 10)
  
        if (!dates.has(date)) dates.set(date, [])
  
        dates.get(date)!.push(battle)
      }
  
      result = Array.from(dates.entries()).map(
        ([date, games]) => {
          const stats = calculateStats(games)
  
          return {
            date,
            games: stats.total_games,
            wins: stats.wins,
            losses: stats.losses,
            draws: stats.draws,
            win_rate: stats.win_rate
          }
        }
      ).sort((a, b) => a.date.localeCompare(b.date))
  
    } else {
      throw new Error(`Unknown endpoint: ${path}`)
    }
  
    return result as T
  }
  