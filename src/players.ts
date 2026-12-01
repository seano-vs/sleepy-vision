import type { KV } from './storage';
import type { Player, SleeperClient } from './sleeper';

export interface PlayerInfo {
  /** Short display name, e.g. "P. Mahomes" or "BUF D/ST". */
  name: string;
  pos: string;
  team: string;
}

interface CacheEntry extends PlayerInfo {
  /** epoch ms — players change teams, so entries expire. */
  t: number;
}

const KEY = 'players:v1';
const TTL_MS = 7 * 24 * 3600 * 1000;
const MAX_ENTRIES = 1500;

export function toInfo(id: string, p: Player | null): PlayerInfo {
  if (!p) return { name: id, pos: '', team: '' };
  const pos = p.position ?? '';
  const team = p.team ?? '';
  if (pos === 'DEF') return { name: `${p.team ?? id} D/ST`, pos, team };
  const first = (p.first_name ?? '').trim();
  const last = (p.last_name ?? '').trim();
  const name = first && last ? `${first[0]}. ${last}` : last || first || id;
  return { name, pos, team };
}

/**
 * Resolves player ids to names one player at a time (the full player dump is ~15 MB,
 * far too much for a phone WebView) and remembers them in the app's storage.
 */
export class PlayerDirectory {
  private cache: Record<string, CacheEntry> | null = null;
  private inflight = new Map<string, Promise<void>>();

  constructor(
    private readonly client: SleeperClient,
    private readonly kv: KV,
    private readonly now: () => number = Date.now,
  ) {}

  private async load(): Promise<Record<string, CacheEntry>> {
    if (this.cache) return this.cache;
    try {
      this.cache = JSON.parse((await this.kv.get(KEY)) ?? '{}');
    } catch {
      this.cache = {};
    }
    return this.cache!;
  }

  private async persist() {
    const cache = await this.load();
    const ids = Object.keys(cache);
    if (ids.length > MAX_ENTRIES) {
      ids.sort((a, b) => cache[a].t - cache[b].t);
      for (const id of ids.slice(0, ids.length - MAX_ENTRIES)) delete cache[id];
    }
    await this.kv.set(KEY, JSON.stringify(cache));
  }

  /** Synchronous lookup of what is already cached. */
  peek(id: string): PlayerInfo | undefined {
    return this.cache?.[id];
  }

  async resolve(ids: Iterable<string>): Promise<Record<string, PlayerInfo>> {
    const cache = await this.load();
    const want = [...new Set(ids)].filter((id) => id && id !== '0');
    const stale = want.filter((id) => !cache[id] || this.now() - cache[id].t > TTL_MS);

    if (stale.length) {
      await mapLimit(stale, 6, (id) => this.fetchOne(id));
      await this.persist();
    }
    const out: Record<string, PlayerInfo> = {};
    for (const id of want) out[id] = cache[id] ?? { name: id, pos: '', team: '' };
    return out;
  }

  private fetchOne(id: string): Promise<void> {
    let p = this.inflight.get(id);
    if (!p) {
      p = this.client
        .getPlayer(id)
        .then((player) => {
          this.cache![id] = { ...toInfo(id, player), t: this.now() };
        })
        .catch(() => {
          /* leave unresolved; we'll show the id and retry next refresh */
        })
        .finally(() => this.inflight.delete(id));
      this.inflight.set(id, p);
    }
    return p;
  }
}

async function mapLimit<T>(items: T[], limit: number, fn: (t: T) => Promise<void>) {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  });
  await Promise.all(workers);
}
