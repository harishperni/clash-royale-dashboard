import { useState, useEffect } from 'react'
import {
  Swords, Trophy, Target, Flame, Crown,
  RefreshCw, Users, TrendingUp, Shield
} from 'lucide-react'
import {
  PieChart, Pie, Cell, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, Tooltip,
  CartesianGrid, Legend
} from 'recharts'
import './App.css'
import {
  isHosted,
  staticApi,
  clearSnapshot
} from './services/staticApi'

const API = 'http://127.0.0.1:8000/api'

interface Stats {
  total_games: number
  wins: number
  losses: number
  draws: number
  win_rate: number
  avg_crowns: number
  longest_win_streak: number
  current_win_streak: number
  longest_loss_streak: number
  three_crown_wins: number
}

interface Friend {
  player_tag: string
  player_name: string
  custom_name: string | null
  games: number
  wins: number
  losses: number
  win_rate: number
}

interface Card {
  id: number
  name: string
  iconUrls?: { medium?: string }
  level?: number
}

interface CardStat {
  id: number
  name: string
  icon: string | null
  games: number
  wins: number
  win_rate: number
  usage_rate: number
}

interface Battle {
  battle_id: string
  battle_time: string
  teammate_name: string
  result: string
  team_crowns: number
  opponent_crowns: number
  game_mode: string
  my_deck: Card[]
  teammate_deck: Card[]
}

interface Trend {
  date: string
  games: number
  wins: number
  losses: number
  draws: number
  win_rate: number
}

async function fetchData<T>(
  endpoint: string,
  signal?: AbortSignal
): Promise<T> {

  if (isHosted) {
    return staticApi<T>(endpoint)
  }

  const response = await fetch(
    `${API}/${endpoint}`,
    { signal }
  )

  if (!response.ok) {
    throw new Error(
      `API request failed: ${response.status}`
    )
  }

  return response.json()
}

function App() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [friends, setFriends] = useState<Friend[]>([])
  const [battles, setBattles] = useState<Battle[]>([])
  const [cards, setCards] = useState<CardStat[]>([])
  const [trends, setTrends] = useState<Trend[]>([])

  const [teammate, setTeammate] = useState('all')
  const [period, setPeriod] = useState('all')
  const [deckOwner, setDeckOwner] = useState('me')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [expandedBattle, setExpandedBattle] = useState('')
  const [lastUpdated, setLastUpdated] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadDashboard() {
      setLoading(true)
      setError('')

      const params = new URLSearchParams()

      if (teammate !== 'all') {
        params.set('teammate', teammate)
      }

      if (period !== 'all') {
        const date = new Date()
        const days = Number(period)

        date.setUTCDate(date.getUTCDate() - days + 1)

        params.set(
          'start_date',
          date.toISOString().split('T')[0]
        )
      }

      const query = params.toString()

      const cardParams = new URLSearchParams(params)
      cardParams.set('deck_owner', deckOwner)

      try {
        const results = await Promise.all([
          fetchData<Stats>(`stats?${query}`, controller.signal),
          fetchData<Friend[]>('friends', controller.signal),
          fetchData<Battle[]>(`battles?${query}`, controller.signal),
          fetchData<CardStat[]>(`cards?${cardParams}`, controller.signal),
          fetchData<Trend[]>(`trends?${query}`, controller.signal)
        ])

        if (controller.signal.aborted) return

        setStats(results[0])
        setFriends(results[1])
        setBattles(results[2])
        setCards(results[3])
        setTrends(results[4])

        setLastUpdated(new Date().toLocaleTimeString())
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : 'Unable to load dashboard'
          )
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadDashboard()

    return () => controller.abort()
  }, [teammate, period, deckOwner, revision])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRevision(value => value + 1)
    }, 60000)

    return () => window.clearInterval(timer)
  }, [])

  async function refreshBattles() {
    if (isHosted) {
      clearSnapshot()
      setRevision(value => value + 1)
      return
    }
    setRefreshing(true)
    setError('')

    try {
      const response = await fetch(`${API}/refresh`, {
        method: 'POST'
      })

      if (!response.ok) {
        throw new Error('Unable to refresh battle history')
      }

      setRevision(value => value + 1)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Refresh failed'
      )
    } finally {
      setRefreshing(false)
    }
  }

  const selectedFriend = friends.find(
    friend => friend.player_tag === teammate
  )

  const pieData = [
    { name: 'Wins', value: stats?.wins ?? 0, color: '#22c55e' },
    { name: 'Losses', value: stats?.losses ?? 0, color: '#ef4444' },
    { name: 'Draws', value: stats?.draws ?? 0, color: '#94a3b8' }
  ]

  const metrics = [
    {
      label: 'Total Battles',
      value: stats?.total_games ?? 0,
      icon: Swords,
      color: 'blue'
    },
    {
      label: 'Win Rate',
      value: `${stats?.win_rate ?? 0}%`,
      icon: Target,
      color: 'green'
    },
    {
      label: 'Victories',
      value: stats?.wins ?? 0,
      icon: Trophy,
      color: 'gold'
    },
    {
      label: 'Defeats',
      value: stats?.losses ?? 0,
      icon: Shield,
      color: 'red'
    },
    {
      label: 'Current Win Streak',
      value: stats?.current_win_streak ?? 0,
      icon: Flame,
      color: 'orange'
    },
    {
      label: 'Longest Win Streak',
      value: stats?.longest_win_streak ?? 0,
      icon: TrendingUp,
      color: 'purple'
    },
    {
      label: 'Average Crowns',
      value: stats?.avg_crowns ?? 0,
      icon: Crown,
      color: 'gold'
    },
    {
      label: 'Three Crown Wins',
      value: stats?.three_crown_wins ?? 0,
      icon: Crown,
      color: 'blue'
    }
  ]

  return (
    <div className="dashboard">

      <header className="header">
        <div className="brand">
          <div className="brand-icon">
            <Swords size={30} />
          </div>
          <div>
            <h1>Clash Royale</h1>
            <p>2v2 BATTLE ANALYTICS</p>
          </div>
        </div>

        <button
          className="refresh-button"
          disabled={refreshing}
          onClick={refreshBattles}
        >
          <RefreshCw
            size={17}
            className={refreshing ? 'spin' : ''}
          />
          {refreshing
  ? 'Refreshing...'
  : isHosted
    ? 'Reload Data'
    : 'Refresh Battles'}
        </button>
      </header>

      <section className="filter-bar">
        <div className="filter">
          <label>PLAYING WITH</label>
          <select
            value={teammate}
            onChange={e => {
              setTeammate(e.target.value)
              setExpandedBattle('')
            }}
          >
            <option value="all">All Teammates</option>
            {friends.map(friend => (
              <option
                key={friend.player_tag}
                value={friend.player_tag}
              >
                {friend.custom_name || friend.player_name}
              </option>
            ))}
          </select>
        </div>

        <div className="filter">
          <label>TIME PERIOD (UTC)</label>
          <select
            value={period}
            onChange={e => setPeriod(e.target.value)}
          >
            <option value="all">All Time</option>
            <option value="1">Today</option>
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
          </select>
        </div>

        <div className="status">
          <span className="status-dot" />
          {loading ? 'Loading...' : `Updated ${lastUpdated}`}
        </div>
      </section>

      {error && <div className="error">{error}</div>}

      <div className="section-heading">
        <div>
          <h2>
            {selectedFriend
              ? `You & ${selectedFriend.custom_name || selectedFriend.player_name}`
              : 'Performance Overview'}
          </h2>
          <p>Your collected 2v2 battle statistics</p>
        </div>
      </div>

      {loading && <p className="muted">Updating statistics...</p>}

      {!loading && !error && stats?.total_games === 0 &&
        <div className="panel">No battles found for these filters.</div>
      }

      <section className="metrics-grid">
        {metrics.map(metric => {
          const Icon = metric.icon

          return (
            <div className="metric-card" key={metric.label}>
              <div className={`metric-icon ${metric.color}`}>
                <Icon size={21} />
              </div>
              <p>{metric.label}</p>
              <h2>{metric.value}</h2>
            </div>
          )
        })}
      </section>

      <section className="charts-grid">

        <div className="panel">
          <h3>Battle Outcomes</h3>

          <div className="donut-wrapper">
            {stats && stats.total_games > 0 ? (
              <>
                <ResponsiveContainer width="100%" height={250}>
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={75}
                      outerRadius={105}
                      stroke="none"
                    >
                      {pieData.map(item => (
                        <Cell key={item.name} fill={item.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>

                <div className="donut-center">
                  <strong>{stats.win_rate}%</strong>
                  <span>Win Rate</span>
                </div>
              </>
            ) : <p className="muted">No battle data</p>}
          </div>

          <div className="legend">
            {pieData.map(item => (
              <div key={item.name}>
                <span style={{ background: item.color }} />
                {item.name}: {item.value}
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <h3>Daily Performance</h3>
          <ResponsiveContainer width="100%" height={290}>
            <BarChart data={trends}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#263349"
                vertical={false}
              />
              <XAxis
                dataKey="date"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: '#94a3b8', fontSize: 11 }}
              />
              <Tooltip />
              <Legend />
              <Bar dataKey="wins" name="Wins" fill="#22c55e" />
              <Bar dataKey="losses" name="Losses" fill="#ef4444" />
              <Bar dataKey="draws" name="Draws" fill="#94a3b8" />
            </BarChart>
          </ResponsiveContainer>
        </div>

      </section>

      <section className="analytics-grid">

        <div className="panel">
          <h3><Users size={19} /> Teammate Leaderboard</h3>
          <p className="muted">All-time comparison. Select a teammate to filter.</p>

          {friends.map(friend => (
            <button
              key={friend.player_tag}
              className={
                `friend-row ${teammate === friend.player_tag ? 'selected' : ''}`
              }
              onClick={() => setTeammate(
                teammate === friend.player_tag
                  ? 'all'
                  : friend.player_tag
              )}
            >
              <div className="avatar">
                {friend.player_name.substring(0, 2).toUpperCase()}
              </div>

              <div className="friend-details">
                <strong>
                  {friend.custom_name || friend.player_name}
                </strong>

                <small>{friend.games} games · {friend.wins} wins</small>

                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${friend.win_rate ?? 0}%` }}
                  />
                </div>
              </div>

              <strong className="green-text">
                {friend.win_rate ?? 0}%
              </strong>
            </button>
          ))}
        </div>

        <div className="panel">
          <div className="panel-heading">
            <h3>Card Performance</h3>
            <select
              value={deckOwner}
              onChange={e => setDeckOwner(e.target.value)}
            >
              <option value="me">My Cards</option>
              <option value="teammate">Teammate Cards</option>
            </select>
          </div>

          <div className="card-list">
            {cards.slice(0, 12).map(card => (
              <div className="card-row" key={card.id}>
                {card.icon && (
                  <img src={card.icon} alt={card.name} />
                )}

                <div className="friend-details">
                  <strong>{card.name}</strong>
                  <small>
                    {card.games} games · {card.usage_rate}% usage
                  </small>
                </div>

                <strong className="green-text">
                  {card.win_rate}%
                </strong>
              </div>
            ))}
          </div>
        </div>

      </section>

      <section className="panel">
        <div className="panel-heading">
          <h3>Battle History</h3>
          <span className="muted">{battles.length} recent records</span>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Date & Time</th>
                <th>Teammate</th>
                <th>Result</th>
                <th>Score</th>
                <th>Game Mode</th>
                <th>Decks</th>
              </tr>
            </thead>

            <tbody>
              {battles.map(battle => (
                <BattleRow
                  key={battle.battle_id}
                  battle={battle}
                  expanded={expandedBattle === battle.battle_id}
                  onExpand={() => setExpandedBattle(
                    expandedBattle === battle.battle_id
                      ? ''
                      : battle.battle_id
                  )}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <footer>
        Personal Clash Royale Analytics · Data collected from Supercell API
      </footer>

    </div>
  )
}

function BattleRow({
  battle,
  expanded,
  onExpand
}: {
  battle: Battle
  expanded: boolean
  onExpand: () => void
}) {
  return (
    <>
      <tr>
        <td>{new Date(battle.battle_time).toLocaleString()}</td>
        <td>{battle.teammate_name}</td>
        <td>
          <span className={`result ${battle.result.toLowerCase()}`}>
            {battle.result}
          </span>
        </td>
        <td className="score">
          {battle.team_crowns} — {battle.opponent_crowns}
        </td>
        <td>{battle.game_mode}</td>
        <td>
          <button className="deck-button" onClick={onExpand}>
            {expanded ? 'Hide' : 'View Decks'}
          </button>
        </td>
      </tr>

      {expanded && (
        <tr>
          <td colSpan={6}>
            <div className="decks-container">
              {[
                { title: 'Your Deck', cards: battle.my_deck },
                { title: `${battle.teammate_name}'s Deck`, cards: battle.teammate_deck }
              ].map(deck => (
                <div key={deck.title}>
                  <h4>{deck.title}</h4>
                  <div className="deck">
                    {deck.cards.map(card => (
                      <div key={card.id} title={card.name}>
                        {card.iconUrls?.medium && (
                          <img
                            src={card.iconUrls.medium}
                            alt={card.name}
                          />
                        )}
                        <small>{card.name}</small>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

export default App
