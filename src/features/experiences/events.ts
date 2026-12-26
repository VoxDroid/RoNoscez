import type { Happening } from '../../api/experiences.ts';
import { calendarFile } from '../../core/calendar.ts';
import { fill, h } from '../../core/dom.ts';
import { ago, day, moment } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { download } from '../../ui/download.ts';
import { icon } from '../../ui/icons.ts';
import { moreList } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { stack } from '../../ui/stack.ts';
import { experienceMeta } from './meta.ts';

const REFRESH = 30_000;

/** What is on now, or what comes next, or null. */
export function nextEvent(ahead: readonly Happening[], now: number): Happening | null {
  return ahead.filter((event) => event.end > now).sort((a, b) => a.start - b.start)[0] ?? null;
}

/** Puts an event into the calendar of the computer. Reminding somebody by itself would need another permission. */
const save = (event: Happening) =>
  button({
    label: t('toCalendar'),
    kind: 'quiet',
    size: 'small',
    onClick: () => download(`${fileName(event.title)}.ics`, calendarFile(event, Date.now()), 'text/calendar'),
  });

/** What every system allows in the name of a file. */
const fileName = (title: string) =>
  title
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, 60) || 'event';

const linkTo = (event: Happening) => h('a', { href: `/events/${event.id}` }, event.title);

/** How long it is until the next event of an experience, and which ones there were. */
export const experienceEvents: Run<'experienceEvents'> = async (context) => {
  const { api, signal, each, place, first } = context;
  const { universeId } = await experienceMeta(context);
  const [ahead, over] = await Promise.all([
    api.experiences.events(universeId, 'ahead', signal).catch(() => []),
    api.experiences.events(universeId, 'over', signal).catch(() => []),
  ]);
  if (signal.aborted || (ahead.length === 0 && over.length === 0)) return;

  const next = h('span', { class: 'rn-next-event' });
  const time = h('span');
  let shown: Happening | null = null;
  const draw = () => {
    const event = nextEvent(ahead, Date.now());
    next.hidden = !event;
    if (!event) return;
    // "In a moment" is as good as now.
    const running = event.start - Date.now() < REFRESH;
    time.textContent = running ? t('eventNow') : t('eventNext', ago(event.start));
    time.title = moment(running ? event.end : event.start);
    // The link stays the same for as long as the event does, so nobody who is on it loses their place.
    if (event !== shown) fill(next, icon('calendar', 16), time, linkTo(event), save(event));
    shown = event;
  };
  draw();
  const timer = setInterval(draw, REFRESH);
  signal.addEventListener('abort', () => clearInterval(timer));

  const row = (event: Happening) =>
    h(
      'article',
      { class: 'rn-row' },
      h('div', { class: 'rn-row-text' }, linkTo(event), h('p', { title: moment(event.end) }, day(event.end))),
      h('div', { class: 'rn-row-side' }, h('small', {}, ago(event.end))),
    );
  const bar = h(
    'div',
    { class: 'rn rn-events' },
    next,
    over.length > 0 &&
      button({
        label: t('pastEvents'),
        kind: 'quiet',
        size: 'small',
        onClick: () => openDialog(t('pastEvents'), moreList(over, row, 12, 'rn-rows'), signal),
      }),
  );
  // Roblox has a part for events while some are ahead, but not always, and mostly it comes late.
  // Until then this is before "At a glance", whichever of the two is there first.
  let remove = stack(place, 'after', await first('.game-description-container'), 'rn-about-panels', 1, bar);
  each('.virtual-event-game-details-container > .container-header', (header) => {
    remove();
    remove = place(bar, 'after', header);
  });
};
