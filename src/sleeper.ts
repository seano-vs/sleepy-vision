// Minimal client for the public, read-only Sleeper API (https://docs.sleeper.com).
// No auth needed: everything is looked up from a username.

const BASE = 'https://api.sleeper.app/v1';

export interface SleeperUser {
  user_id: string;
  username: string;
  display_name: string;
}

export interface NflState {
  week: number;
  display_week: number;
  season: string;
  league_season: string;
  season_type: 'pre' | 'regular' | 'post' | 'off' | string;
}

export interface League {
  league_id: string;
  name: string;
  season: string;
  status: 'pre_draft' | 'drafting' | 'in_season' | 'complete' | string;
  total_rosters: number;
  roster_positions: string[];
  settings: { playoff_week_start?: number; [k: string]: unknown };
}

export interface Roster {
  roster_id: number;
  owner_id: string | null;
  co_owners: string[] | null;
  starters: string[];
  settings: {
    wins: number;
    losses: number;
    ties: number;
    fpts?: number;
    fpts_decimal?: number;
  };
}

export interface LeagueUser {
  user_id: string;
  display_name: string;
  metadata?: { team_name?: string } | null;
}

export interface Matchup {
  roster_id: number;
  matchup_id: number | null;
  points: number;
  custom_points?: number | null;
  starters: string[];
  starters_points: number[];
}

export interface Player {
  player_id: string;
  first_name: string | null;
  last_name: string | null;
  position: string | null;
  team: string | null;
}

export type Fetch = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class SleeperError extends Error {}

export class SleeperClient {
  constructor(private readonly fetchImpl: Fetch = (u) => fetch(u)) {}

  private async get<T>(path: string): Promise<T> {
    let res;
    try {
      res = await this.fetchImpl(BASE + path);
    } catch {
      throw new SleeperError('Network error reaching Sleeper');
    }
    if (!res.ok) throw new SleeperError(`Sleeper returned ${res.status}`);
    return (await res.json()) as T;
  }

  /** Returns null when the username doesn't exist (Sleeper answers 200 + `null`). */
  async getUser(username: string): Promise<SleeperUser | null> {
    const name = username.trim();
    if (!name) return null;
    return this.get<SleeperUser | null>(`/user/${encodeURIComponent(name)}`);
  }

  getState(): Promise<NflState> {
    return this.get('/state/nfl');
  }

  getLeagues(userId: string, season: string): Promise<League[]> {
    return this.get<League[] | null>(`/user/${userId}/leagues/nfl/${season}`).then((l) => l ?? []);
  }

  getLeague(leagueId: string): Promise<League> {
    return this.get(`/league/${leagueId}`);
  }

  getRosters(leagueId: string): Promise<Roster[]> {
    return this.get(`/league/${leagueId}/rosters`);
  }

  getUsers(leagueId: string): Promise<LeagueUser[]> {
    return this.get(`/league/${leagueId}/users`);
  }

  getMatchups(leagueId: string, week: number): Promise<Matchup[]> {
    return this.get<Matchup[] | null>(`/league/${leagueId}/matchups/${week}`).then((m) => m ?? []);
  }

  getPlayer(playerId: string): Promise<Player | null> {
    return this.get(`/players/nfl/${encodeURIComponent(playerId)}`);
  }
}
