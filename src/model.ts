import { clean } from './glasses/layout';
import type { League, LeagueUser, Matchup, Roster } from './sleeper';

export interface TeamStanding {
  rosterId: number;
  name: string;
  wins: number;
  losses: number;
  ties: number;
  /** Season points for. */
  pf: number;
  rank: number;
  isMe: boolean;
}

export interface Starter {
  slot: string;
  playerId: string; // '0' means an empty slot
  points: number;
}

export interface Side {
  rosterId: number;
  name: string;
  points: number;
  starters: Starter[];
}

export interface LeagueSummary {
  leagueId: string;
  name: string;
  status: League['status'];
  week: number;
  totalRosters: number;
  me: TeamStanding | null;
  standings: TeamStanding[];
  /** null when there is no head-to-head this week (bye, playoffs eliminated, offseason). */
  matchup: { me: Side; opp: Side | null } | null;
}

export interface LeagueBundle {
  league: League;
  rosters: Roster[];
  users: LeagueUser[];
  matchups: Matchup[];
}

export function record(t: Pick<TeamStanding, 'wins' | 'losses' | 'ties'>): string {
  return t.ties ? `${t.wins}-${t.losses}-${t.ties}` : `${t.wins}-${t.losses}`;
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function teamName(roster: Roster, users: Map<string, LeagueUser>): string {
  const u = roster.owner_id ? users.get(roster.owner_id) : undefined;
  return clean(u?.metadata?.team_name ?? '') || clean(u?.display_name ?? '') || `Team ${roster.roster_id}`;
}

function ownsRoster(r: Roster, userId: string): boolean {
  return r.owner_id === userId || (r.co_owners ?? []).includes(userId);
}

export function buildStandings(rosters: Roster[], users: LeagueUser[], userId: string): TeamStanding[] {
  const byId = new Map(users.map((u) => [u.user_id, u]));
  const rows = rosters.map((r) => {
    const s = r.settings ?? ({} as Roster['settings']);
    return {
      rosterId: r.roster_id,
      name: teamName(r, byId),
      wins: s.wins ?? 0,
      losses: s.losses ?? 0,
      ties: s.ties ?? 0,
      pf: (s.fpts ?? 0) + (s.fpts_decimal ?? 0) / 100,
      rank: 0,
      isMe: ownsRoster(r, userId),
    };
  });
  const pct = (t: TeamStanding) => {
    const g = t.wins + t.losses + t.ties;
    return g ? (t.wins + t.ties / 2) / g : 0;
  };
  rows.sort((a, b) => pct(b) - pct(a) || b.wins - a.wins || b.pf - a.pf);
  rows.forEach((r, i) => (r.rank = i + 1));
  return rows;
}

function side(m: Matchup, slots: string[], name: string): Side {
  return {
    rosterId: m.roster_id,
    name,
    points: m.custom_points ?? m.points ?? 0,
    starters: (m.starters ?? []).map((playerId, i) => ({
      slot: slots[i] ?? '',
      playerId,
      points: m.starters_points?.[i] ?? 0,
    })),
  };
}

export function summarize(b: LeagueBundle, userId: string, week: number): LeagueSummary {
  const standings = buildStandings(b.rosters, b.users, userId);
  const me = standings.find((t) => t.isMe) ?? null;
  const nameOf = (rid: number) => standings.find((t) => t.rosterId === rid)?.name ?? `Team ${rid}`;
  const slots = (b.league.roster_positions ?? []).filter((p) => p !== 'BN' && p !== 'IR' && p !== 'TAXI');

  let matchup: LeagueSummary['matchup'] = null;
  const mine = me ? b.matchups.find((m) => m.roster_id === me.rosterId) : undefined;
  if (mine) {
    const opp =
      mine.matchup_id != null
        ? b.matchups.find((m) => m.matchup_id === mine.matchup_id && m.roster_id !== mine.roster_id)
        : undefined;
    matchup = {
      me: side(mine, slots, nameOf(mine.roster_id)),
      opp: opp ? side(opp, slots, nameOf(opp.roster_id)) : null,
    };
  }

  return {
    leagueId: b.league.league_id,
    name: clean(b.league.name) || 'League',
    status: b.league.status,
    week,
    totalRosters: b.league.total_rosters ?? b.rosters.length,
    me,
    standings,
    matchup,
  };
}

/** Every player id that appears in a lineup we'll display. */
export function starterIds(s: LeagueSummary): string[] {
  if (!s.matchup) return [];
  return [...s.matchup.me.starters, ...(s.matchup.opp?.starters ?? [])]
    .map((x) => x.playerId)
    .filter((id) => id && id !== '0');
}
