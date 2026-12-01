import { describe, expect, it } from 'vitest';
import { OsEventTypeList } from '@evenrealities/even_hub_sdk';
import { DEMO_LEAGUE_ID, DEMO_USER_ID, DEMO_USERNAME, DEMO_WEEK, demoFetch } from '../src/demo/demo';
import { GlassesController } from '../src/glasses/controller';
import { translate } from '../src/glasses/even-host';
import type { GlassesHost, Input } from '../src/glasses/host';
import { BODY_LINES, LIST_ITEM_W, TEXT_W, cols, width } from '../src/glasses/layout';
import { leaguePages, type Screen } from '../src/glasses/screens';
import { ordinal } from '../src/model';
import { toInfo } from '../src/players';
import { LeagueService } from '../src/service';
import { SleeperClient } from '../src/sleeper';
import { MemoryKV, saveSettings } from '../src/storage';

const bodyOf = (s: Screen) => (s.kind === 'text' ? s.body : '');
const client = () => new SleeperClient(demoFetch());

async function snapshot() {
  return new LeagueService(client(), new MemoryKV()).load(DEMO_USER_ID);
}

class FakeHost implements GlassesHost {
  screens: Screen[] = [];
  exited = 0;
  get last() {
    return this.screens[this.screens.length - 1];
  }
  async show(s: Screen) {
    this.screens.push(s);
  }
  onInput(_cb: (i: Input) => void) {
    return () => {};
  }
  async exit() {
    this.exited++;
  }
}

async function controller(hidden: string[] = []) {
  const kv = new MemoryKV();
  await saveSettings(kv, { username: DEMO_USERNAME, userId: DEMO_USER_ID, hiddenLeagues: hidden });
  const service = new LeagueService(client(), kv);
  const host = new FakeHost();
  const c = new GlassesController({
    host,
    refreshMs: 0,
    getSettings: async () => JSON.parse((await kv.get('settings'))!),
    load: (id, o) => service.load(id, o),
  });
  await c.start();
  return { c, host, kv };
}

describe('league summary', () => {
  it('finds my team, standings and this week’s matchup', async () => {
    const snap = await snapshot();
    expect(snap.week).toBe(DEMO_WEEK);
    expect(snap.leagues).toHaveLength(2);

    const l = snap.leagues.find((x) => x.leagueId === DEMO_LEAGUE_ID)!;
    expect(l.me?.name).toBe('Kamara is the new DJ'); // the fixture owner's team_name
    expect(l.me).toMatchObject({ wins: 7, losses: 6, ties: 0 });
    expect(l.me!.pf).toBeCloseTo(1776.06);
    expect(l.standings.map((t) => t.rank)).toEqual(l.standings.map((_, i) => i + 1));

    const m = l.matchup!;
    expect(m.me.points).toBeCloseTo(120.34);
    expect(m.opp).not.toBeNull();
    expect(m.me.starters).toHaveLength(9);
    expect(m.me.starters.map((s) => s.slot)).toEqual(['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'DEF']);
    expect(snap.players['4035'].name).toBe('A. Kamara');
    expect(snap.players['CLE'].name).toBe('CLE D/ST');
  });

  it('strips characters the glasses font cannot draw', async () => {
    const snap = await snapshot();
    const names = snap.leagues[0].standings.map((t) => t.name);
    expect(names).toContain('Bless em 🙏'); // flag emoji dropped, supported emoji kept
  });

  it('formats players and ordinals', () => {
    expect(toInfo('x', { player_id: 'x', first_name: 'Josh', last_name: 'Allen', position: 'QB', team: 'BUF' }).name).toBe('J. Allen');
    expect(toInfo('x', null).name).toBe('x');
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st']);
  });

  it('treats an unknown username as missing', async () => {
    expect(await client().getUser('nobody-here')).toBeNull();
    expect(await client().getUser(DEMO_USERNAME)).toMatchObject({ user_id: DEMO_USER_ID });
  });
});

describe('glasses layout', () => {
  it('aligns columns and truncates to fit', () => {
    const line = cols([
      { text: 'A very very very long fantasy football team name that will not fit', x: 0 },
      { text: '123.45', x: TEXT_W, align: 'right' },
    ]);
    expect(line.endsWith('123.45')).toBe(true);
    expect(line).toContain('...');
    expect(width(line)).toBeLessThanOrEqual(TEXT_W + 3);
  });

  it('keeps every page within the display', async () => {
    const snap = await snapshot();
    for (const l of snap.leagues) {
      for (const p of leaguePages(l, snap.players)) {
        const lines = p.body.split('\n');
        expect(lines.length).toBeLessThanOrEqual(BODY_LINES);
        for (const line of lines) expect(width(line)).toBeLessThanOrEqual(TEXT_W + 3);
      }
    }
  });
});

describe('controller', () => {
  it('shows the league list, opens a league and pages through it', async () => {
    const { c, host } = await controller();
    expect(host.last.kind).toBe('list');
    if (host.last.kind !== 'list') return;
    expect(host.last.items).toHaveLength(2);
    expect(host.last.header).toContain(`Week ${DEMO_WEEK}`);

    await c.handle({ type: 'tap', index: 0 });
    expect(host.last.kind).toBe('text');
    expect(host.last.header).toMatch(/Week 10\s+1\/\d+$/);
    expect(bodyOf(host.screens[host.screens.length - 1])).toContain('Kamara is the new DJ');

    await c.handle({ type: 'next' });
    expect(host.last.header).toMatch(/You\s+120\.34\s+2\/5$/);
    await c.handle({ type: 'prev' });
    await c.handle({ type: 'prev' }); // clamps at the first page
    expect(host.last.header).toMatch(/1\//);

    // Swipe to the end: last page is standings.
    for (let i = 0; i < 10; i++) await c.handle({ type: 'next' });
    expect(host.last.header).toMatch(/Standings/);

    await c.handle({ type: 'back' });
    expect(host.last.kind).toBe('list');
    await c.handle({ type: 'back' });
    expect(host.exited).toBe(1);
  });

  it('opens the only league directly and respects hidden leagues', async () => {
    const { c, host } = await controller(['900000000000000002']);
    expect(host.last.kind).toBe('text');
    expect(host.last.header).toMatch(/Week 10/);
    await c.handle({ type: 'back' });
    expect(host.exited).toBe(1);
  });

  it('asks for setup when no username is saved', async () => {
    const host = new FakeHost();
    const c = new GlassesController({ host, refreshMs: 0, getSettings: async () => null, load: () => Promise.reject() });
    await c.start();
    expect(host.last.kind === 'text' && host.last.body).toMatch(/Sleeper username/);
  });

  it('shows an error and retries on tap', async () => {
    const host = new FakeHost();
    let calls = 0;
    const c = new GlassesController({
      host,
      refreshMs: 0,
      getSettings: async () => ({ username: 'x', userId: '1', hiddenLeagues: [] }),
      load: async () => {
        calls++;
        throw new Error('offline');
      },
    });
    await c.start();
    expect(host.last.kind === 'text' && host.last.body).toMatch(/Couldn't reach Sleeper/);
    await c.handle({ type: 'tap' });
    expect(calls).toBe(2);
  });
});

describe('event translation', () => {
  it('maps touchpad events to inputs', () => {
    expect(translate({ listEvent: { currentSelectItemIndex: 2 } } as never)).toEqual({ type: 'tap', index: 2 });
    expect(translate({ listEvent: { currentSelectItemName: 'b' } } as never, ['a', 'b'])).toEqual({ type: 'tap', index: 1 });
    expect(translate({ listEvent: {} } as never)).toEqual({ type: 'tap', index: 0 });
    expect(translate({ textEvent: { eventType: OsEventTypeList.SCROLL_BOTTOM_EVENT } } as never)).toEqual({ type: 'next' });
    expect(translate({ textEvent: { eventType: OsEventTypeList.SCROLL_TOP_EVENT } } as never)).toEqual({ type: 'prev' });
    expect(translate({ textEvent: {} } as never)).toEqual({ type: 'tap' });
    expect(translate({ sysEvent: { eventType: OsEventTypeList.DOUBLE_CLICK_EVENT } } as never)).toEqual({ type: 'back' });
    expect(translate({ sysEvent: { eventType: OsEventTypeList.IMU_DATA_REPORT } } as never)).toBeNull();
    expect(translate({ menuItemClickEvent: { itemID: 1 } } as never)).toEqual({ type: 'menu', id: 1 });
  });

  it('keeps list items inside the item width', async () => {
    const { host } = await controller();
    if (host.screens[host.screens.length - 1].kind !== 'list') throw new Error('expected list');
    for (const it of (host.last as { items: string[] }).items) expect(width(it)).toBeLessThanOrEqual(LIST_ITEM_W + 3);
  });
});
