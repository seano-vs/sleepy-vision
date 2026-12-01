import type { Screen } from './screens';

/** User intent, already translated from raw touchpad / ring events. */
export type Input =
  | { type: 'next' } // swipe forward
  | { type: 'prev' } // swipe back
  | { type: 'tap'; index?: number } // index set when a list row was tapped
  | { type: 'back' } // double tap
  | { type: 'menu'; id: number }
  | { type: 'foreground'; active: boolean };

export const MENU_REFRESH = 1;
export const MENU_LEAGUES = 2;

export interface GlassesHost {
  show(screen: Screen): Promise<void>;
  onInput(cb: (input: Input) => void): () => void;
  /** Ask the system to close the app (it may confirm with the user). */
  exit(): Promise<void>;
}

/** Fans one screen out to several hosts (e.g. the glasses plus the phone preview). */
export class TeeHost implements GlassesHost {
  constructor(private readonly hosts: GlassesHost[]) {}
  async show(screen: Screen) {
    await Promise.all(this.hosts.map((h) => h.show(screen)));
  }
  onInput(cb: (input: Input) => void) {
    const offs = this.hosts.map((h) => h.onInput(cb));
    return () => offs.forEach((off) => off());
  }
  async exit() {
    await Promise.all(this.hosts.map((h) => h.exit()));
  }
}
