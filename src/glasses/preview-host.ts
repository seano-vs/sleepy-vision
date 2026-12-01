import type { GlassesHost, Input } from './host';
import { width } from './layout';
import type { Screen } from './screens';

/**
 * A 576×288 mock of the G2 display on the phone page. Mirrors whatever the glasses show,
 * and its buttons / arrow keys emit the same inputs as the touchpad.
 */
export class PreviewHost implements GlassesHost {
  private listeners = new Set<(i: Input) => void>();
  private screen: Screen | null = null;
  private selected = 0;
  private readonly display: HTMLElement;

  constructor(root: HTMLElement) {
    root.innerHTML = `
      <div class="g2-frame"><div class="g2-display" role="img" aria-label="Glasses display preview"></div></div>
      <div class="g2-controls">
        <button type="button" data-act="prev" title="Swipe back (←)">‹ Back</button>
        <button type="button" data-act="tap" title="Tap (Enter)">Tap</button>
        <button type="button" data-act="back" title="Double-tap (Esc)">Double-tap</button>
        <button type="button" data-act="next" title="Swipe forward (→)">Fwd ›</button>
      </div>`;
    this.display = root.querySelector('.g2-display')!;
    root.querySelector('.g2-controls')!.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest('button')?.dataset.act;
      if (act) this.act(act as 'prev' | 'next' | 'tap' | 'back');
    });
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.closest('input, textarea')) return;
      const map: Record<string, 'prev' | 'next' | 'tap' | 'back'> = {
        ArrowLeft: 'prev',
        ArrowUp: 'prev',
        ArrowRight: 'next',
        ArrowDown: 'next',
        Enter: 'tap',
        Escape: 'back',
      };
      const act = map[e.key];
      if (act) {
        e.preventDefault();
        this.act(act);
      }
    });
    this.fit();
    new ResizeObserver(() => this.fit()).observe(root);
  }

  /** Scale the fixed-size display to the available width. */
  private fit() {
    const frame = this.display.parentElement!;
    const scale = Math.min(1, frame.clientWidth / 576);
    this.display.style.transform = `scale(${scale})`;
    frame.style.height = `${288 * scale}px`;
  }

  private act(act: 'prev' | 'next' | 'tap' | 'back') {
    // On the real glasses a list scrolls its own selection; emulate that here.
    if (this.screen?.kind === 'list' && (act === 'prev' || act === 'next')) {
      const n = this.screen.items.length;
      this.selected = Math.max(0, Math.min(n - 1, this.selected + (act === 'next' ? 1 : -1)));
      this.paint();
      return;
    }
    const input: Input = act === 'tap' && this.screen?.kind === 'list' ? { type: 'tap', index: this.selected } : { type: act };
    this.listeners.forEach((l) => l(input));
  }

  async show(screen: Screen) {
    if (screen.kind !== 'list' || this.screen?.kind !== 'list') this.selected = 0;
    this.screen = screen;
    this.paint();
  }

  private paint() {
    const s = this.screen;
    if (!s) return;
    const body =
      s.kind === 'text'
        ? `<div class="g2-body">${s.body.split('\n').map(line).join('')}</div>`
        : `<ol class="g2-list">${s.items
            .map((it, i) => `<li class="${i === this.selected ? 'sel' : ''}">${line(it)}</li>`)
            .join('')}</ol>`;
    this.display.innerHTML = `<div class="g2-header">${line(s.header)}</div>${body}`;
    // Squeeze/stretch each word to the width the G2 font would give it.
    this.display.querySelectorAll<HTMLElement>('.g2-line span').forEach((el) => {
      const actual = el.offsetWidth;
      const want = Number(el.dataset.w);
      if (actual && want) el.style.transform = `scaleX(${want / actual})`;
    });
    // Keep the selected row visible without scrolling the whole page.
    const sel = this.display.querySelector<HTMLElement>('.sel');
    const list = sel?.parentElement;
    if (sel && list) {
      if (sel.offsetTop < list.scrollTop) list.scrollTop = sel.offsetTop;
      else if (sel.offsetTop + sel.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = sel.offsetTop + sel.offsetHeight - list.clientHeight;
    }
  }

  onInput(cb: (i: Input) => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  async exit() {
    /* nothing to close on the phone */
  }
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * Place each word at the x position the G2 firmware would draw it (measured with the
 * glasses' own font metrics), so space-padded columns line up like they do on device.
 */
function line(text: string): string {
  let out = '';
  let prefix = '';
  for (const part of text.split(/( +)/)) {
    if (part && !part.startsWith(' ')) out += `<span style="left:${width(prefix)}px" data-w="${width(part)}">${esc(part)}</span>`;
    prefix += part;
  }
  return `<div class="g2-line">${out}</div>`;
}
