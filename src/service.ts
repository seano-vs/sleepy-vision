import { PlayerDirectory, type PlayerInfo } from './players';
import { starterIds, summarize, type LeagueSummary } from './model';
import type { League, LeagueUser, NflState, SleeperClient } from './sleeper';
import type { KV } from './storage';

export interface Snapshot {
  state: NflState;
  week: number;
  /** All leagues for the user this season, including ones hidden from the glasses. */
  leagues: LeagueSummary[];
  players: Record<string, PlayerInfo>;
  fetchedAt: number;
}

/** Loads everything the glasses and phone screens need for one Sleeper user. */
export class LeagueService {
  readonly players: PlayerDirectory;
  private leagueList: { key: string; leagues: League[] } | null = null;
  private usersCache = new Map<string, LeagueUser[]>();

  constructor(
    private readonly client: SleeperClient,
    kv: KV,
  ) {
    this.players = new PlayerDirectory(client, kv);
  }

  /** The week whose matchups are worth showing right now, or 0 if none. */
  static activeWeek(state: NflState): number {
    if (state.season_type !== 'regular' && state.season_type !== 'post') return 0;
    return state.display_week || state.week || 0;
  }

  async load(userId: string, opts: { reloadLeagues?: boolean } = {}): Promise<Snapshot> {
    const state = await this.client.getState();
    const season = state.league_season || state.season;
    const week = LeagueService.activeWeek(state);

    // The league list rarely changes; refetch only on explicit reload or a new user/season.
    const key = `${userId}:${season}`;
    if (opts.reloadLeagues || this.leagueList?.key !== key) {
      this.leagueList = { key, leagues: await this.client.getLeagues(userId, season) };
      this.usersCache.clear();
    }

    const leagues = await Promise.all(
      this.leagueList.leagues.map(async (league) => {
        const [rosters, users, matchups] = await Promise.all([
          this.client.getRosters(league.league_id),
          this.users(league.league_id),
          week ? this.client.getMatchups(league.league_id, week) : Promise.resolve([]),
        ]);
        return summarize({ league, rosters, users, matchups }, userId, week);
      }),
    );

    const players = await this.players.resolve(leagues.flatMap(starterIds));
    return { state, week, leagues, players, fetchedAt: Date.now() };
  }

  private async users(leagueId: string) {
    let u = this.usersCache.get(leagueId);
    if (!u) {
      u = await this.client.getUsers(leagueId);
      this.usersCache.set(leagueId, u);
    }
    return u;
  }
}
