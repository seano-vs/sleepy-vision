import type { LeagueSummary, Side, TeamStanding } from '../model';
import { ordinal, record } from '../model';
import type { PlayerInfo } from '../players';
import { BODY_LINES, LIST_ITEM_W, TEXT_W, chunk, cols, spread } from './layout';

/** Everything the glasses can show is one of these two shapes. */
export type Screen =
  | { kind: 'list'; header: string; items: string[] }
  | { kind: 'text'; header: string; body: string };

export interface LeaguePage {
  title: string;
  body: string;
}

const pts = (n: number, digits = 2) => n.toFixed(digits);

const SLOT_LABELS: Record<string, string> = {
  FLEX: 'FLX',
  SUPER_FLEX: 'SF',
  REC_FLEX: 'RFX',
  WRRB_FLEX: 'W/R',
  WRRB_WRT: 'W/R',
  IDP_FLEX: 'IDP',
};
const slotLabel = (slot: string) => SLOT_LABELS[slot] ?? slot;

export function header(left: string, right = ''): string {
  return spread(left, right);
}

export function messageScreen(title: string, ...lines: string[]): Screen {
  return { kind: 'text', header: header('Sleepy Vision', title), body: lines.join('\n') };
}

// ---------- home: one row per league ----------

export function leagueListItem(s: LeagueSummary): string {
  let right: string;
  const m = s.matchup;
  if (m?.opp) {
    const lead = m.me.points - m.opp.points;
    const arrow = lead > 0 ? '▲' : lead < 0 ? '▼' : '•';
    right = `${arrow} ${pts(m.me.points, 1)}-${pts(m.opp.points, 1)}`;
  } else if (s.me) {
    right = `${record(s.me)}  ${ordinal(s.me.rank)}`;
  } else {
    right = statusLabel(s);
  }
  return spread(s.name, right, LIST_ITEM_W);
}

export function homeScreen(leagues: LeagueSummary[], week: number): Screen {
  return {
    kind: 'list',
    header: header('Sleeper', week ? `Week ${week}` : 'Offseason'),
    items: leagues.map(leagueListItem),
  };
}

// ---------- league detail pages ----------

function statusLabel(s: LeagueSummary): string {
  switch (s.status) {
    case 'pre_draft':
      return 'Pre-draft';
    case 'drafting':
      return 'Drafting';
    case 'complete':
      return 'Final';
    default:
      return '';
  }
}

function summaryLine(me: TeamStanding, total: number): string {
  return `${record(me)}  ·  ${ordinal(me.rank)} of ${total}  ·  ${pts(me.pf, 1)} PF`;
}

function matchupPage(s: LeagueSummary): LeaguePage {
  const m = s.matchup!;
  const lines: string[] = [];
  const row = (marker: string, side: Side) =>
    cols([
      { text: marker, x: 0 },
      { text: side.name, x: 18 },
      { text: pts(side.points), x: TEXT_W, align: 'right' },
    ]);

  lines.push(row('›', m.me));
  if (m.opp) {
    lines.push(row('', m.opp));
    lines.push('');
    const lead = m.me.points - m.opp.points;
    if (lead > 0) lines.push(`▲ Winning by ${pts(lead)}`);
    else if (lead < 0) lines.push(`▼ Losing by ${pts(-lead)}`);
    else lines.push(m.me.points === 0 ? 'Not started' : 'Tied');
  } else {
    lines.push('', 'No opponent this week');
  }
  if (s.me) lines.push('', summaryLine(s.me, s.totalRosters));
  return { title: `Week ${s.week}`, body: lines.join('\n') };
}

function lineupPages(side: Side, title: string, players: Record<string, PlayerInfo>): LeaguePage[] {
  const rows = side.starters.map((st) => {
    const empty = !st.playerId || st.playerId === '0';
    const p = players[st.playerId];
    const name = empty ? '(empty)' : p ? (p.team && p.pos !== 'DEF' ? `${p.name}  ${p.team}` : p.name) : st.playerId;
    return cols([
      { text: slotLabel(st.slot), x: 0 },
      { text: name, x: 52 },
      { text: empty ? '' : pts(st.points, 1), x: TEXT_W, align: 'right' },
    ]);
  });
  // The team total rides in the page title so a standard lineup fits on one screen.
  const titled = `${title}  ${pts(side.points)}`;
  return chunk(rows, BODY_LINES).map((part) => ({ title: titled, body: part.join('\n') }));
}

function standingsPages(s: LeagueSummary): LeaguePage[] {
  const rows = s.standings.map((t) =>
    cols([
      { text: t.isMe ? '›' : '', x: 0 },
      { text: String(t.rank), x: 36, align: 'right' },
      { text: t.name, x: 48 },
      { text: record(t), x: 430, align: 'right' },
      { text: pts(t.pf, 1), x: TEXT_W, align: 'right' },
    ]),
  );
  return chunk(rows, BODY_LINES).map((part) => ({ title: 'Standings', body: part.join('\n') }));
}

function overviewPage(s: LeagueSummary): LeaguePage {
  const lines: string[] = [];
  const status = statusLabel(s);
  if (status) lines.push(status);
  if (s.me) lines.push(s.me.name, summaryLine(s.me, s.totalRosters));
  else lines.push("You don't have a team in this league");
  if (s.status === 'in_season' && s.week) lines.push('', 'No matchup this week');
  return { title: 'Overview', body: lines.join('\n') };
}

/** The swipeable pages for one league, in order. */
export function leaguePages(s: LeagueSummary, players: Record<string, PlayerInfo>): LeaguePage[] {
  const pages: LeaguePage[] = [];
  if (s.matchup) {
    pages.push(matchupPage(s));
    pages.push(...lineupPages(s.matchup.me, 'You', players));
    if (s.matchup.opp) pages.push(...lineupPages(s.matchup.opp, `vs ${s.matchup.opp.name}`, players));
  } else {
    pages.push(overviewPage(s));
  }
  if (s.standings.length) pages.push(...standingsPages(s));
  return pages;
}

export function leagueScreen(s: LeagueSummary, page: LeaguePage, index: number, count: number): Screen {
  const right = `${page.title}  ${index + 1}/${count}`;
  return { kind: 'text', header: spread(s.name, right), body: page.body };
}
