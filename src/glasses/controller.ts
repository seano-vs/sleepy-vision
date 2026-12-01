import type { LeagueSummary } from '../model';
import type { Snapshot } from '../service';
import type { Settings } from '../storage';
import { MENU_LEAGUES, MENU_REFRESH, type GlassesHost, type Input } from './host';
import { homeScreen, leaguePages, leagueScreen, messageScreen, type Screen } from './screens';

type View = { name: 'home' } | { name: 'league'; leagueId: string; page: number };

export interface ControllerDeps {
  host: GlassesHost;
  getSettings(): Promise<Settings | null>;
  load(userId: string, opts?: { reloadLeagues?: boolean }): Promise<Snapshot>;
  /** Called after every successful load so the phone UI can mirror the data. */
  onSnapshot?(s: Snapshot): void;
  onError?(e: unknown): void;
  /** Auto-refresh period while the app is in the foreground. 0 disables. */
  refreshMs?: number;
}

/** Owns what's on the glasses: navigation state, data refresh and input handling. */
export class GlassesController {
  private view: View = { name: 'home' };
  private settings: Settings | null = null;
  private snapshot: Snapshot | null = null;
  private error: string | null = null;
  private loading = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private off: (() => void) | null = null;

  constructor(private readonly deps: ControllerDeps) {}

  async start() {
    this.off = this.deps.host.onInput((i) => void this.handle(i));
    await this.reload();
    this.startTimer();
  }

  stop() {
    this.off?.();
    this.stopTimer();
  }

  /** Re-read settings (e.g. after the user saved a new username) and fetch everything. */
  async reload() {
    const prevUser = this.settings?.userId;
    this.settings = await this.deps.getSettings();
    if (this.settings?.userId !== prevUser) {
      this.snapshot = null;
      this.view = { name: 'home' };
    }
    await this.refresh({ reloadLeagues: true });
  }

  /** Re-read settings that don't need a fetch (e.g. hidden leagues) and redraw. */
  async applySettings() {
    this.settings = await this.deps.getSettings();
    await this.render();
  }

  async refresh(opts: { reloadLeagues?: boolean } = {}) {
    if (!this.settings) {
      await this.render();
      return;
    }
    if (this.loading) return;
    this.loading = true;
    if (!this.snapshot) await this.render(); // shows "Loading…"
    try {
      this.snapshot = await this.deps.load(this.settings.userId, opts);
      this.error = null;
      this.deps.onSnapshot?.(this.snapshot);
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
      this.deps.onError?.(e);
    } finally {
      this.loading = false;
    }
    await this.render();
  }

  visibleLeagues(): LeagueSummary[] {
    if (!this.snapshot) return [];
    const hidden = new Set(this.settings?.hiddenLeagues ?? []);
    return this.snapshot.leagues.filter((l) => !hidden.has(l.leagueId));
  }

  /** With a single league there's no point in a one-row menu: open it directly. */
  private effectiveView(): View {
    const leagues = this.visibleLeagues();
    if (this.view.name === 'home' && leagues.length === 1) {
      return { name: 'league', leagueId: leagues[0].leagueId, page: 0 };
    }
    return this.view;
  }

  screen(): Screen {
    if (!this.settings) {
      return messageScreen(
        'Setup',
        'Open Sleepy Vision in the Even app',
        'on your phone and enter your',
        'Sleeper username.',
      );
    }
    if (!this.snapshot) {
      if (this.error) return messageScreen('Error', "Couldn't reach Sleeper.", this.error, '', 'Tap to retry.');
      return messageScreen('', `Loading leagues for @${this.settings.username}…`);
    }

    const leagues = this.visibleLeagues();
    if (!this.snapshot.leagues.length) {
      return messageScreen(
        '',
        `No ${this.snapshot.state.league_season} NFL leagues`,
        `found for @${this.settings.username}.`,
      );
    }
    if (!leagues.length) return messageScreen('', 'All leagues are hidden.', 'Choose some on your phone.');

    const view = this.effectiveView();
    if (view.name === 'league') {
      const league = leagues.find((l) => l.leagueId === view.leagueId);
      if (league) {
        const pages = leaguePages(league, this.snapshot.players);
        const page = Math.min(view.page, pages.length - 1);
        return leagueScreen(league, pages[page], page, pages.length);
      }
    }
    return homeScreen(leagues, this.snapshot.week);
  }

  private pageCount(leagueId: string): number {
    const league = this.visibleLeagues().find((l) => l.leagueId === leagueId);
    return league && this.snapshot ? leaguePages(league, this.snapshot.players).length : 1;
  }

  async handle(input: Input) {
    if (input.type === 'foreground') {
      if (input.active) {
        this.startTimer();
        await this.refresh();
      } else this.stopTimer();
      return;
    }
    if (input.type === 'menu') {
      if (input.id === MENU_REFRESH) await this.refresh({ reloadLeagues: true });
      if (input.id === MENU_LEAGUES) {
        this.view = { name: 'home' };
        await this.render();
      }
      return;
    }

    // Nothing to navigate yet: a tap retries.
    if (!this.snapshot || !this.visibleLeagues().length) {
      if (input.type === 'tap') await this.reload();
      else if (input.type === 'back') await this.deps.host.exit();
      return;
    }

    const view = this.effectiveView();
    const single = this.visibleLeagues().length === 1;

    if (view.name === 'home') {
      if (input.type === 'tap') {
        const league = this.visibleLeagues()[input.index ?? 0];
        if (league) this.view = { name: 'league', leagueId: league.leagueId, page: 0 };
      } else if (input.type === 'back') {
        await this.deps.host.exit();
        return;
      } else return; // the list scrolls itself
    } else {
      const count = this.pageCount(view.leagueId);
      switch (input.type) {
        case 'next':
          this.view = { ...view, page: Math.min(view.page + 1, count - 1) };
          break;
        case 'prev':
          this.view = { ...view, page: Math.max(view.page - 1, 0) };
          break;
        case 'tap':
          this.view = { ...view, page: (view.page + 1) % count };
          break;
        case 'back':
          if (single) {
            await this.deps.host.exit();
            return;
          }
          this.view = { name: 'home' };
          break;
      }
    }
    await this.render();
  }

  private render() {
    return this.deps.host.show(this.screen());
  }

  private startTimer() {
    const ms = this.deps.refreshMs ?? 60_000;
    if (!ms || this.timer) return;
    this.timer = setInterval(() => void this.refresh(), ms);
  }

  private stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
