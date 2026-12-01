import {
  CreateStartUpPageContainer,
  ListContainerProperty,
  MenuContainerProperty,
  OsEventTypeList,
  RebuildPageContainer,
  StartUpPageCreateResult,
  TextContainerProperty,
  TextContainerUpgrade,
  type EvenAppBridge,
  type EvenHubEvent,
} from '@evenrealities/even_hub_sdk';
import { BODY_H, BODY_Y, DISPLAY_W, HEADER_H, PAD } from './layout';
import { MENU_LEAGUES, MENU_REFRESH, type GlassesHost, type Input } from './host';
import type { Screen } from './screens';

const HEADER = { id: 1, name: 'hdr' };
const BODY = { id: 2, name: 'body' };

const menu = () =>
  new MenuContainerProperty({
    menuItems: [
      { itemName: 'Refresh', itemID: MENU_REFRESH },
      { itemName: 'All leagues', itemID: MENU_LEAGUES },
    ],
  } as Partial<MenuContainerProperty>);

function headerText(content: string) {
  return new TextContainerProperty({
    xPosition: 0,
    yPosition: 0,
    width: DISPLAY_W,
    height: HEADER_H,
    paddingLength: PAD,
    containerID: HEADER.id,
    containerName: HEADER.name,
    content,
    textColor: 2, // dimmer than the body so the content stands out
    isEventCapture: 0,
    zOrderIndex: 1,
  });
}

function pageFor(screen: Screen) {
  const common = { containerTotalNum: 2, menuObject: menu() };
  if (screen.kind === 'text') {
    return {
      ...common,
      textObject: [
        headerText(screen.header),
        new TextContainerProperty({
          xPosition: 0,
          yPosition: BODY_Y,
          width: DISPLAY_W,
          height: BODY_H,
          paddingLength: PAD,
          containerID: BODY.id,
          containerName: BODY.name,
          content: screen.body,
          isEventCapture: 1,
          zOrderIndex: 2,
        }),
      ],
    };
  }
  return {
    ...common,
    textObject: [headerText(screen.header)],
    listObject: [
      new ListContainerProperty({
        xPosition: 0,
        yPosition: BODY_Y,
        width: DISPLAY_W,
        height: BODY_H,
        paddingLength: PAD,
        containerID: BODY.id,
        containerName: BODY.name,
        itemContainer: {
          itemCount: screen.items.length,
          itemWidth: DISPLAY_W - 2 * PAD,
          isItemSelectBorderEn: 1,
          itemName: screen.items,
        },
        isEventCapture: 1,
        zOrderIndex: 2,
      } as Partial<ListContainerProperty>),
    ],
  };
}

const sameItems = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Renders screens on the G2 through the Even app bridge. */
export class EvenHost implements GlassesHost {
  private created = false;
  private current: Screen | null = null;
  private listItems: string[] = [];
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly bridge: EvenAppBridge) {}

  show(screen: Screen): Promise<void> {
    // Serialize: bridge calls must not interleave.
    this.queue = this.queue.then(() => this.render(screen)).catch((e) => console.error('[glasses]', e));
    return this.queue;
  }

  private async render(next: Screen) {
    const prev = this.current;
    // Same layout? Patch text in place instead of rebuilding — no flicker, keeps list selection.
    if (prev && prev.kind === next.kind) {
      if (next.kind === 'text' && prev.kind === 'text') {
        if (prev.header !== next.header) await this.upgrade(HEADER, next.header);
        if (prev.body !== next.body) await this.upgrade(BODY, next.body);
        this.current = next;
        return;
      }
      if (next.kind === 'list' && sameItems(this.listItems, next.items)) {
        if (prev.header !== next.header) await this.upgrade(HEADER, next.header);
        this.current = next;
        return;
      }
    }

    const page = pageFor(next);
    if (!this.created) {
      const res = await this.bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page));
      if (res !== StartUpPageCreateResult.success) throw new Error(`createStartUpPageContainer: ${res}`);
      this.created = true;
    } else if (!(await this.bridge.rebuildPageContainer(new RebuildPageContainer(page)))) {
      throw new Error('rebuildPageContainer failed');
    }
    this.current = next;
    this.listItems = next.kind === 'list' ? next.items : [];
  }

  private upgrade(c: { id: number; name: string }, content: string) {
    return this.bridge.textContainerUpgrade(
      new TextContainerUpgrade({ containerID: c.id, containerName: c.name, content }),
    );
  }

  onInput(cb: (input: Input) => void): () => void {
    return this.bridge.onEvenHubEvent((e) => {
      const input = translate(e, this.listItems);
      if (input) cb(input);
    });
  }

  async exit() {
    await this.bridge.shutDownPageContainer(1);
  }
}

/** Map a raw hub event to an Input. Exported for tests. */
export function translate(e: EvenHubEvent, listItems: string[] = []): Input | null {
  if (e.menuItemClickEvent?.itemID != null) return { type: 'menu', id: e.menuItemClickEvent.itemID };

  if (e.listEvent) {
    const t = e.listEvent.eventType;
    // CLICK_EVENT is 0, which protobuf JSON omits — so a missing type means click.
    if (t === undefined || t === OsEventTypeList.CLICK_EVENT) {
      let index = e.listEvent.currentSelectItemIndex;
      if (index == null && e.listEvent.currentSelectItemName != null) {
        const i = listItems.indexOf(e.listEvent.currentSelectItemName);
        if (i >= 0) index = i;
      }
      return { type: 'tap', index: index ?? 0 };
    }
    return fromType(t);
  }
  if (e.textEvent) return fromType(e.textEvent.eventType ?? OsEventTypeList.CLICK_EVENT);
  if (e.sysEvent) return fromType(e.sysEvent.eventType ?? OsEventTypeList.CLICK_EVENT);
  return null;
}

function fromType(t: OsEventTypeList | undefined): Input | null {
  switch (t) {
    case OsEventTypeList.CLICK_EVENT:
      return { type: 'tap' };
    case OsEventTypeList.DOUBLE_CLICK_EVENT:
      return { type: 'back' };
    case OsEventTypeList.SCROLL_BOTTOM_EVENT:
      return { type: 'next' };
    case OsEventTypeList.SCROLL_TOP_EVENT:
      return { type: 'prev' };
    case OsEventTypeList.FOREGROUND_ENTER_EVENT:
      return { type: 'foreground', active: true };
    case OsEventTypeList.FOREGROUND_EXIT_EVENT:
      return { type: 'foreground', active: false };
    default:
      return null;
  }
}
