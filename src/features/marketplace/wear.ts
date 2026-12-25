import type { ToWear, WornNow } from '../../api/avatar.ts';
import { askEditor, isAccessory, KINDS, MORE_EVENT, MOST, tellEditor } from '../../core/accessories.ts';
import { fill, h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { ApiError, type ApiFailure } from '../../core/http.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { icon } from '../../ui/icons.ts';
import { failure, panel, skeleton } from '../../ui/layout.ts';
import { picture } from '../../ui/picture.ts';

/**
 * What to save so that exactly these accessories are worn. Clothes, body,
 * animations and everything else stay as they are, and so does the way in which
 * an accessory is worn. `back` is something that was on before.
 */
export function wearing(now: readonly WornNow[], chosen: readonly number[], back?: WornNow): ToWear[] {
  const known = new Map([...(back ? [back] : []), ...now].map((asset) => [asset.id, asset]));
  const keep = ({ id, meta }: ToWear): ToWear => (meta === undefined ? { id } : { id, meta });
  return [
    ...now.filter((asset) => !isAccessory(asset)).map(keep),
    ...[...new Set(chosen)].slice(0, MOST).map((id) => keep(known.get(id) ?? { id })),
  ];
}

/** Whether both are the same things, in any order. */
export function same(one: readonly number[], other: readonly number[]): boolean {
  const set = new Set(one);
  return set.size === new Set(other).size && other.every((id) => set.has(id));
}

/** Whether one accessory took the place of another of its kind, though there was room for both. */
export function swapped(before: readonly WornNow[], after: readonly WornNow[]): boolean {
  const only = (one: readonly WornNow[], other: readonly WornNow[]) =>
    one.filter((thing) => isAccessory(thing) && !other.some(({ id }) => id === thing.id));
  const [on, off] = [only(after, before), only(before, after)];
  const alike = on.length === 1 && off.length === 1 && on[0]?.assetType.id === off[0]?.assetType.id;
  return alike && before.filter(isAccessory).length < MOST;
}

/** Time to read what went wrong before the page loads again. */
export const READING = 3500;
/** How long Roblox may need until it gives back what was just saved. */
export const SETTLE = 1500;
const TRIES = 3;

/** Every way in which Roblox's own editor saves what is worn. */
const SAVES = /^https:\/\/avatar\.roblox\.com\/.*(wear|remove)/i;

/** What Roblox answers when it turned a change away, so that nothing happened. */
const TURNED_AWAY: readonly unknown[] = ['busy', 'signedOut', 'forbidden'] satisfies ApiFailure[];

const idsOf = (list: readonly WornNow[]) => list.map(({ id }) => id);

/** These outlive the feature being turned off and on, because a request does too. */
let saving: Promise<unknown> = Promise.resolve();
/** When somebody last saved, which Roblox may not know everywhere yet. */
let saved = 0;

const wait = (time: number) => new Promise<void>((resolve) => setTimeout(resolve, time));

/**
 * Lets Roblox's own editor keep up to ten accessories of any kind (editor.ts
 * does that part), and shows next to the avatar what is on and what was taken
 * off. A press on one of those is the only thing here that saves by itself.
 */
export const wearMore: Run<'wearMore'> = async ({ api, signal, place, first }) => {
  document.addEventListener(MORE_EVENT, (event) => event.preventDefault(), { signal });
  const side = await first('.left-wrapper');
  const address = location.pathname;
  const { root, body, detail } = panel(t('accessories'), 'wearing');

  let owner = 0;
  let now: WornNow[] = [];
  let off: WornNow[] = [];
  let busy = false;
  let news = '';
  let turn = 0;
  /** Whether Roblox's editor was seen to take something off to stay within its own limits. */
  let limited = false;

  /**
   * What Roblox says is worn. Right after a save it can be out of date, so it
   * is compared with what the editor shows, or with what is `expected` when the
   * editor does not say.
   */
  const settled = async (expected?: readonly number[]) => {
    for (let left = TRIES - 1; ; left--) {
      const list = await api.avatar.worn(signal);
      const wanted = askEditor().ids ?? expected;
      const agreed = !wanted || same(wanted, idsOf(list));
      if (agreed || left === 0) return { list, agreed };
      await wait(SETTLE);
      signal.throwIfAborted();
    }
  };

  const take = (next: WornNow[]) => {
    const on = new Set(idsOf(next));
    const gone = now.filter((thing) => isAccessory(thing) && !on.has(thing.id));
    const all = new Map([...gone, ...off].map((thing) => [thing.id, thing]));
    off = [...all.values()].filter(({ id }) => !on.has(id)).slice(0, MOST);
    now = next;
  };

  /** Saves one change. Gives back what went wrong, and whether the avatar may be different now. */
  const store = async (thing: WornNow, on: boolean): Promise<{ problem: string | null; changed: boolean }> => {
    for (let again = true; ; again = false) {
      let sent = false;
      try {
        const early = saved + SETTLE - Date.now();
        if (early > 0) await wait(early);
        const person = await api.avatar.owner(signal);
        // Last, because it is what the change is based on. Saving takes off whatever is not in the list.
        const { list, agreed } = await settled(idsOf(now));
        if (person !== owner || !agreed) return { problem: t('wearOther'), changed: false };
        const others = idsOf(list.filter(isAccessory)).filter((id) => id !== thing.id);
        if (on && others.length >= MOST) return { problem: t('wearFull'), changed: false };
        signal.throwIfAborted();
        const before = askEditor().ids;
        sent = true;
        const { success, refused } = await api.avatar.wear(wearing(list, on ? [thing.id, ...others] : others, thing));
        if (!success || refused.length > 0) return { problem: t('wearRefused'), changed: true };
        // Roblox's editor saved something too, and only one of the two lists can be there now.
        if (before && !same(before, askEditor().ids ?? [])) return { problem: t('wearAtOnce'), changed: true };
        const rest = list.filter(({ id }) => id !== thing.id);
        take(on ? [thing, ...rest] : rest);
        return { problem: null, changed: true };
      } catch (error) {
        const kind = error instanceof ApiError && error.kind;
        // Usually Roblox wants a new token, which is there now. It takes another look too, because it may be the token of somebody else.
        if (kind === 'forbidden' && again) continue;
        if (sent && !TURNED_AWAY.includes(kind)) return { problem: t('wearUnsure'), changed: true };
        return { problem: t('wearNotSent'), changed: false };
      }
    }
  };

  const change = async (thing: WornNow, on: boolean) => {
    if (busy) return;
    busy = true;
    turn++;
    news = '';
    draw();
    const work = store(thing, on);
    saving = work;
    const { problem, changed } = await work;
    if (changed) saved = Date.now();
    busy = false;
    news = problem ?? '';
    draw();
    root.querySelector<HTMLElement>(`[data-rn-asset="${thing.id}"]`)?.focus();
    if (!changed) {
      if (problem === t('wearOther')) void refresh();
      return;
    }
    // Roblox's editor saves its own list with the next press, so it has to know about this one.
    if (problem === null && tellEditor(thing.id, on)) return;
    busy = true;
    draw();
    if (problem !== null) await wait(READING);
    // Not a page that was opened in the meantime.
    if (location.pathname === address) location.reload();
  };

  const tile = (thing: WornNow, on: boolean) =>
    h(
      'li',
      {},
      h(
        'button',
        {
          type: 'button',
          class: 'rn-worn',
          title: thing.name,
          'aria-label': t(on ? 'takeOff' : 'putBack', thing.name),
          'data-rn-asset': String(thing.id),
          disabled: busy || (!on && now.filter(isAccessory).length >= MOST),
          onClick: () => void change(thing, !on),
        },
        picture(api.thumbnails.get('Asset', thing.id)),
        icon(on ? 'close' : 'plus', 16),
      ),
    );

  const draw = () => {
    const on = now.filter(isAccessory);
    const rest = now.filter((thing) => !isAccessory(thing));
    const counts = (['Hat', 'Hair', 'Face', 'Ear', 'Eye', 'Neck', 'Shoulder', 'Front', 'Back', 'Waist'] as const)
      .map((kind) => ({ name: t(`wear_${kind}`), count: on.filter(({ assetType }) => assetType.id === KINDS[kind]).length }))
      .filter(({ count }) => count > 0);
    detail.textContent = t('foundOf', full(on.length), full(MOST));
    fill(
      body,
      h(
        'ul',
        { class: 'rn-slots' },
        on.map((thing) => tile(thing, true)),
        Array.from({ length: MOST - on.length }, () => h('li', { class: 'rn-free', 'aria-hidden': 'true' })),
      ),
      h(
        'p',
        { class: 'rn-note', role: 'status' },
        busy ? t('wearSaving') : counts.map(({ name, count }) => `${name} ${full(count)}`).join(' · '),
      ),
      news && h('p', { class: 'rn-wear-news', role: 'alert' }, news),
      limited && h('p', { class: 'rn-note' }, t('wearLimits')),
      off.length > 0 && [
        h('h3', {}, t('takenOff')),
        h(
          'ul',
          { class: 'rn-slots rn-off' },
          off.map((thing) => tile(thing, false)),
        ),
      ],
      rest.length > 0 &&
        h(
          'details',
          { class: 'rn-rest' },
          h('summary', {}, plural('wearRest', rest.length)),
          h(
            'ul',
            {},
            rest.map(({ id, name }) => h('li', {}, h('a', { href: `/catalog/${id}/item` }, name))),
          ),
        ),
    );
  };

  /** Reads again what is worn. An answer that comes after a newer question does not count. */
  const refresh = async () => {
    const mine = ++turn;
    const [person, { list }] = await Promise.all([api.avatar.owner(signal), settled()]);
    if (mine !== turn || busy) return;
    const before = now;
    take(list);
    // What somebody else took off is not yours to put on.
    if (person !== owner) off = [];
    else limited = !askEditor().open && (limited || swapped(before, list));
    owner = person;
    draw();
  };

  const start = async () => {
    fill(body, skeleton(5, 'tile'));
    try {
      await saving;
      [owner, now] = await Promise.all([api.avatar.owner(signal), api.avatar.worn(signal)]);
      draw();
    } catch (error) {
      if (!signal.aborted)
        fill(
          body,
          failure(error, () => void start()),
        );
    }
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const saves = new PerformanceObserver((seen) => {
    if (busy || owner === 0 || !seen.getEntries().some(({ name }) => SAVES.test(name))) return;
    saved = Date.now();
    clearTimeout(timer);
    // Several presses in a row are one look. Without the editor to compare with, it has to come later.
    timer = setTimeout(() => void refresh().catch(() => undefined), askEditor().ids ? 400 : SETTLE);
  });
  saves.observe({ type: 'resource' });
  signal.addEventListener('abort', () => {
    saves.disconnect();
    clearTimeout(timer);
  });

  place(root, 'append', side);
  await start();
};
