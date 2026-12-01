import { waitForEvenAppBridge, type EvenAppBridge } from '@evenrealities/even_hub_sdk';
import { DEMO_USERNAME, DEMO_USER_ID, demoFetch } from './demo/demo';
import { GlassesController } from './glasses/controller';
import { EvenHost } from './glasses/even-host';
import { TeeHost, type GlassesHost } from './glasses/host';
import { PreviewHost } from './glasses/preview-host';
import { ordinal, record, type LeagueSummary } from './model';
import { LeagueService, type Snapshot } from './service';
import { SleeperClient } from './sleeper';
import { BridgeKV, BrowserKV, MemoryKV, loadSettings, saveSettings, type KV, type Settings } from './storage';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

/** Resolves to the Even app bridge, or null when running in a normal browser. */
async function detectBridge(): Promise<EvenAppBridge | null> {
  const hasHost = () => !!(window as unknown as { flutter_inappwebview?: unknown }).flutter_inappwebview;
  for (let i = 0; i < 10 && !hasHost(); i++) await new Promise((r) => setTimeout(r, 100));
  if (!hasHost()) return null;
  return Promise.race([waitForEvenAppBridge(), new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
}

async function boot() {
  const demo = new URLSearchParams(location.search).has('demo');
  const bridge = await detectBridge();

  let kv: KV;
  if (demo) {
    const mem = new MemoryKV();
    await saveSettings(mem, { username: DEMO_USERNAME, userId: DEMO_USER_ID, hiddenLeagues: [] });
    kv = mem;
  } else kv = bridge ? new BridgeKV(bridge) : new BrowserKV();

  const client = new SleeperClient(demo ? demoFetch() : undefined);
  const service = new LeagueService(client, kv);

  const mode = $('#mode');
  if (demo || !bridge) {
    mode.hidden = false;
    mode.textContent = demo ? 'Demo data' : 'Browser preview — not connected to glasses';
  }

  const preview = new PreviewHost($('#preview'));
  const host: GlassesHost = bridge ? new TeeHost([new EvenHost(bridge), preview]) : preview;

  const controller = new GlassesController({
    host,
    getSettings: () => loadSettings(kv),
    load: (userId, opts) => service.load(userId, opts),
    onSnapshot: (s) => void renderLeagues(s),
    onError: (e) => setStatus('#updated', e instanceof Error ? e.message : String(e), true),
  });

  // ---- username form ----
  const settings = await loadSettings(kv);
  const input = $<HTMLInputElement>('#username');
  input.value = settings?.username ?? '';
  if (settings) setStatus('#user-status', `Showing leagues for @${settings.username}`);

  $('#user-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const save = $<HTMLButtonElement>('#save');
    const name = input.value.trim();
    if (!name) return;
    save.disabled = true;
    setStatus('#user-status', 'Looking up…');
    try {
      const user = await client.getUser(name);
      if (!user) {
        setStatus('#user-status', `No Sleeper user named “${name}”.`, true);
        return;
      }
      const prev = await loadSettings(kv);
      const next: Settings = {
        username: user.username || name,
        userId: user.user_id,
        hiddenLeagues: prev?.userId === user.user_id ? prev.hiddenLeagues : [],
      };
      await saveSettings(kv, next);
      input.value = next.username;
      setStatus('#user-status', `Showing leagues for @${next.username}`);
      await controller.reload();
    } catch (err) {
      setStatus('#user-status', err instanceof Error ? err.message : String(err), true);
    } finally {
      save.disabled = false;
    }
  });

  $('#refresh').addEventListener('click', () => void controller.refresh({ reloadLeagues: true }));

  // ---- league list with show/hide toggles ----
  async function renderLeagues(snap: Snapshot) {
    const s = await loadSettings(kv);
    const hidden = new Set(s?.hiddenLeagues ?? []);
    $('#leagues-card').hidden = snap.leagues.length === 0;
    const list = $('#leagues');
    list.replaceChildren(
      ...snap.leagues.map((l) => {
        const li = document.createElement('li');
        const id = `lg-${l.leagueId}`;
        li.innerHTML = `<label class="info" for="${id}"><div class="name"></div><div class="meta"></div></label>
          <input type="checkbox" id="${id}" ${hidden.has(l.leagueId) ? '' : 'checked'} aria-label="Show on glasses" />`;
        li.querySelector('.name')!.textContent = l.name;
        li.querySelector('.meta')!.textContent = leagueMeta(l);
        li.querySelector('input')!.addEventListener('change', async (ev) => {
          const cur = await loadSettings(kv);
          if (!cur) return;
          const set = new Set(cur.hiddenLeagues);
          if ((ev.target as HTMLInputElement).checked) set.delete(l.leagueId);
          else set.add(l.leagueId);
          await saveSettings(kv, { ...cur, hiddenLeagues: [...set] });
          await controller.applySettings();
        });
        return li;
      }),
    );
    const t = new Date(snap.fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    setStatus('#updated', `Updated ${t} · refreshes every minute while open`);
  }

  await controller.start();
}

function leagueMeta(l: LeagueSummary): string {
  const parts: string[] = [];
  if (l.me) parts.push(`${record(l.me)} · ${ordinal(l.me.rank)} of ${l.totalRosters}`);
  const m = l.matchup;
  if (m?.opp) parts.push(`Wk ${l.week}: ${m.me.points.toFixed(1)} – ${m.opp.points.toFixed(1)} vs ${m.opp.name}`);
  return parts.join('  ·  ') || l.status.replace('_', ' ');
}

function setStatus(sel: string, text: string, error = false) {
  const el = $(sel);
  el.textContent = text;
  el.classList.toggle('error', error);
}

void boot();
