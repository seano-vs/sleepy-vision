// Offline demo data: a real (2018, public) Sleeper league from the API docs, replayed as if
// it were week 10 of the current season. Used by `?demo` and by the tests.
import league from './fixtures/league.json';
import rosters from './fixtures/rosters.json';
import users from './fixtures/users.json';
import matchups from './fixtures/matchups.json';
import players from './fixtures/players.json';
import type { Fetch } from '../sleeper';

export const DEMO_USERNAME = 'demo';
/** Owner of roster 1 ("Giant Dolphins") in the fixture league. */
export const DEMO_USER_ID = '189140835533586432';
export const DEMO_WEEK = 10;

const LEAGUE_ID = (league as { league_id: string }).league_id;
const SECOND_ID = '900000000000000002';

type AnyRoster = { roster_id: number; owner_id: string | null };

// A second league so the home list has something to scroll: same teams, but the demo user
// owns a different roster there.
function secondLeague() {
  const l = { ...(league as object), league_id: SECOND_ID, name: 'Work League' };
  const r = (rosters as AnyRoster[]).map((x) => ({ ...x, league_id: SECOND_ID }));
  const a = r.find((x) => x.roster_id === 1)!;
  const b = r.find((x) => x.roster_id === 7)!;
  [a.owner_id, b.owner_id] = [b.owner_id, a.owner_id];
  return { league: l, rosters: r };
}

export function demoFetch(): Fetch {
  const second = secondLeague();
  const routes: [RegExp, (m: RegExpMatchArray) => unknown][] = [
    [/\/state\/nfl$/, () => ({ week: DEMO_WEEK, display_week: DEMO_WEEK, season: '2018', league_season: '2018', season_type: 'regular' })],
    [/\/user\/([^/]+)$/, (m) => (m[1] === DEMO_USERNAME || m[1] === DEMO_USER_ID ? { user_id: DEMO_USER_ID, username: DEMO_USERNAME, display_name: 'Demo' } : null)],
    [/\/user\/\d+\/leagues\/nfl\/\d+$/, () => [league, second.league]],
    [/\/league\/(\d+)\/rosters$/, (m) => (m[1] === SECOND_ID ? second.rosters : rosters)],
    [/\/league\/(\d+)\/users$/, () => users],
    [/\/league\/(\d+)\/matchups\/\d+$/, () => matchups],
    [/\/league\/(\d+)$/, (m) => (m[1] === SECOND_ID ? second.league : league)],
    [/\/players\/nfl\/([^/]+)$/, (m) => (players as Record<string, unknown>)[m[1]] ?? null],
  ];
  return async (url) => {
    for (const [re, fn] of routes) {
      const m = url.match(re);
      if (m) {
        const body = structuredClone(fn(m));
        return { ok: true, status: 200, json: async () => body };
      }
    }
    return { ok: false, status: 404, json: async () => null };
  };
}

export { LEAGUE_ID as DEMO_LEAGUE_ID, SECOND_ID as DEMO_SECOND_LEAGUE_ID };
