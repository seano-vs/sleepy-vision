import type { EvenAppBridge } from '@evenrealities/even_hub_sdk';

/** Async key/value store. Backed by the Even app on device, localStorage in a browser. */
export interface KV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export class BridgeKV implements KV {
  constructor(private readonly bridge: EvenAppBridge) {}
  async get(key: string) {
    const v = await this.bridge.getLocalStorage(key);
    return v ? v : null; // the bridge returns '' for missing keys
  }
  async set(key: string, value: string) {
    await this.bridge.setLocalStorage(key, value);
  }
}

export class BrowserKV implements KV {
  constructor(private readonly prefix = 'sleepy-vision:') {}
  async get(key: string) {
    try {
      return localStorage.getItem(this.prefix + key);
    } catch {
      return null;
    }
  }
  async set(key: string, value: string) {
    try {
      localStorage.setItem(this.prefix + key, value);
    } catch {
      /* private mode etc. — settings just won't persist */
    }
  }
}

export class MemoryKV implements KV {
  readonly data = new Map<string, string>();
  async get(key: string) {
    return this.data.get(key) ?? null;
  }
  async set(key: string, value: string) {
    this.data.set(key, value);
  }
}

export interface Settings {
  username: string;
  userId: string;
  /** League ids the user chose not to show on the glasses. */
  hiddenLeagues: string[];
}

const SETTINGS_KEY = 'settings';

export async function loadSettings(kv: KV): Promise<Settings | null> {
  const raw = await kv.get(SETTINGS_KEY);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<Settings>;
    if (!s.username || !s.userId) return null;
    return { username: s.username, userId: s.userId, hiddenLeagues: s.hiddenLeagues ?? [] };
  } catch {
    return null;
  }
}

export function saveSettings(kv: KV, s: Settings): Promise<void> {
  return kv.set(SETTINGS_KEY, JSON.stringify(s));
}
