import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Happening } from '../../../../src/api/experiences.ts';
import { day, moment } from '../../../../src/core/format.ts';
import { nextEvent } from '../../../../src/features/experiences/events.ts';
import { $, $$, byName, page, run, textOf } from '../../../support/feature.ts';
import { type Call, status } from '../../../support/roblox.ts';

const WHERE = 'https://www.roblox.com/games/20/Game';
const EVENTS = 'apis /virtual-events/v2/universes/10/experience-events';
const NOW = Date.parse('2026-06-15T12:00:00Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const meta = '<div id="game-detail-meta-data" data-universe-id="10" data-place-id="20" data-root-place-id="20"></div>';
const SECTION = '<div class="virtual-event-game-details-container"><div class="container-header"></div></div>';
const DESCRIPTION = '<div class="game-description-container"></div>';

const event = (id: string, title: string, start: number, end: number) => ({
  id,
  title,
  eventTime: { startUtc: new Date(NOW + start).toISOString(), endUtc: new Date(NOW + end).toISOString() },
});

const SOON = event('11', 'Summer party', 2 * DAY, 3 * DAY);
const LATER = event('12', 'Autumn party', 9 * DAY, 10 * DAY);
const OLD = event('1', 'Spring party', -40 * DAY, -39 * DAY);
const OLDER = event('2', 'Winter party', -90 * DAY, -89 * DAY);

const answers = (ahead: unknown[], over: unknown[]) => (call: Call) => ({
  data: call.url.searchParams.has('endsAfter') ? ahead : over,
});

const next = () => document.querySelector<HTMLElement>('.rn-next-event');
const said = () => textOf($('.rn-next-event > span'));
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

async function open(routes: unknown = answers([LATER, SOON], [OLDER, OLD]), html = SECTION + DESCRIPTION) {
  page(meta + html);
  return run('experienceEvents', WHERE, { [EVENTS]: routes });
}

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

describe('nextEvent', () => {
  const at = (id: string, start: number, end: number): Happening => ({ id, title: id, start, end });

  it('is what is on now, or what starts first', () => {
    const list = [at('late', 30, 40), at('on', 5, 25), at('soon', 20, 22)];
    expect(nextEvent(list, 10)?.id).toBe('on');
    expect(nextEvent(list, 26)?.id).toBe('late');
    expect(list.map(({ id }) => id)).toEqual(['late', 'on', 'soon']);
  });

  it('is nothing once everything has ended', () => {
    expect(nextEvent([at('a', 1, 10)], 10)).toBeNull();
    expect(nextEvent([], 0)).toBeNull();
  });
});

describe('events of an experience', () => {
  it('says how long it is until the next one, below the heading that Roblox has for events', async () => {
    const { roblox, errors } = await open();
    await vi.waitFor(() => expect(next()).not.toBeNull());
    expect(said()).toBe('Next event in 2 days');
    expect($('.rn-next-event > span').title).toBe(moment(NOW + 2 * DAY));
    expect($('.rn-next-event a').getAttribute('href')).toBe('/events/11');
    expect(textOf($('.rn-next-event a'))).toBe('Summer party');
    expect($$('.rn-next-event svg')).toHaveLength(1);
    expect($('.container-header').nextElementSibling).toBe($('.rn-events'));
    expect(roblox.to(EVENTS)).toHaveLength(2);
    expect(errors).toEqual([]);
  });

  it('says that one is on now, and until when', async () => {
    await open(answers([event('5', 'Now', -HOUR, HOUR)], []));
    await vi.waitFor(() => expect(next()).not.toBeNull());
    expect(said()).toBe('Happening now');
    expect($('.rn-next-event > span').title).toBe(moment(NOW + HOUR));
    expect($$('.rn-events button').map(textOf)).toEqual(['Save for my calendar']);
  });

  it.each([
    ['Summer party: 2026/27!', 'Summer party 202627.ics'],
    ['???', 'event.ics'],
  ])('puts "%s" into the calendar of the computer', async (title, name) => {
    let file: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      file = blob as Blob;
      return 'blob:x';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    await open(answers([event('5', title, HOUR, 2 * HOUR)], []));
    await vi.waitFor(() => expect(next()).not.toBeNull());
    byName('Save for my calendar').click();
    expect(names).toEqual([name]);
    expect(await file?.text()).toContain('DTSTART:20260615T130000Z');
    expect(file?.type).toBe('text/calendar');
  });

  it('moves on as time does, and goes quiet after the last one', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await open(answers([SOON, LATER], []));
    await vi.waitFor(() => expect(said()).toBe('Next event in 2 days'));
    const at = (time: number) => {
      vi.mocked(Date.now).mockReturnValue(time);
      vi.advanceTimersByTime(30_000);
    };
    at(NOW + 2.5 * DAY);
    expect(said()).toBe('Happening now');
    at(NOW + 3 * DAY);
    expect(said()).toBe('Next event in 6 days');
    expect(textOf($('.rn-next-event a'))).toBe('Autumn party');
    at(NOW + 11 * DAY);
    expect(next()?.hidden).toBe(true);
  });

  it('shows the past ones in a window, the latest first', async () => {
    await open(answers([], [OLDER, OLD]), DESCRIPTION);
    await vi.waitFor(() => expect($$('.rn-events')).toHaveLength(1));
    // Roblox has no part for events then, so it stands below the description.
    expect($('.game-description-container').nextElementSibling?.firstElementChild).toBe($('.rn-events'));
    expect(next()?.hidden).toBe(true);
    byName('Past events').click();
    expect(textOf($('dialog h2'))).toBe('Past events');
    const rows = $$('dialog article');
    expect(rows.map((row) => textOf($('a', row)))).toEqual(['Spring party', 'Winter party']);
    expect($('a', rows[0]).getAttribute('href')).toBe('/events/1');
    // The day on which it ended.
    expect(textOf($('.rn-row-text p', rows[0]))).toBe(day(NOW - 39 * DAY));
    expect($('.rn-row-text p', rows[0]).title).toBe(moment(NOW - 39 * DAY));
    expect(textOf($('.rn-row-side', rows[0]))).toBe('5 weeks ago');
    byName('Close', $('dialog')).click();
    await vi.waitFor(() => expect($$('dialog')).toHaveLength(0));
  });

  it('shows twelve past ones at first, and goes on where the keyboard was', async () => {
    const many = Array.from({ length: 14 }, (_, index) => event(String(index + 1), `E${index}`, -(index + 2) * DAY, -DAY));
    await open(answers([], many));
    await vi.waitFor(() => expect($$('.rn-events')).toHaveLength(1));
    byName('Past events').click();
    expect($$('dialog article')).toHaveLength(12);
    byName('Show more', $('dialog')).click();
    expect($$('dialog article')).toHaveLength(14);
    expect(document.activeElement).toBe($$('dialog article a')[12]);
  });

  it.each([
    ['there are none', answers([], [])],
    ['Roblox fails', status(500)],
  ])('adds nothing when %s', async (_, routes) => {
    const { errors } = await open(routes);
    await pause();
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it.each([
    ['past', 'endsBefore', 'Next event in 2 days', 0],
    ['coming', 'endsAfter', '', 1],
  ])('shows the other half when the %s ones cannot be read', async (_, broken, text, buttons) => {
    const { errors } = await open((call: Call) =>
      call.url.searchParams.has(broken) ? status(403) : answers([SOON], [OLD])(call),
    );
    await vi.waitFor(() => expect($$('.rn-events')).toHaveLength(1));
    expect(textOf(document.querySelector('.rn-next-event > span'))).toBe(text);
    expect($$('.rn-events > button')).toHaveLength(buttons);
    expect(errors).toEqual([]);
  });

  it('stands below the description, and moves below the heading of Roblox when that one comes late', async () => {
    await open(answers([SOON], []), DESCRIPTION);
    await vi.waitFor(() => expect($$('.game-description-container + .rn-about-panels > .rn-events')).toHaveLength(1));
    page(SECTION);
    await vi.waitFor(() => expect($$('.container-header + .rn-events')).toHaveLength(1));
    expect($$('.rn-events')).toHaveLength(1);
    // Dropped by itself, it goes back below the heading, not to where it was at first.
    $('.rn-events').remove();
    await pause();
    expect($$('.container-header + .rn-events')).toHaveLength(1);
    // And to the new one when Roblox draws that part again.
    $('.virtual-event-game-details-container').remove();
    page(SECTION);
    await vi.waitFor(() => expect($$('.container-header + .rn-events')).toHaveLength(1));
    expect($$('.rn-events')).toHaveLength(1);
  });

  it('waits for the description', async () => {
    const { roblox } = await open(answers([SOON], []), '');
    await vi.waitFor(() => expect(roblox.to(EVENTS)).toHaveLength(2));
    await pause();
    expect($$('.rn')).toHaveLength(0);
    page(DESCRIPTION);
    await vi.waitFor(() => expect($$('.game-description-container + .rn-about-panels > .rn-events')).toHaveLength(1));
  });

  it.each([
    ['the events', 'experienceEvents', 'experienceFacts'],
    ['the numbers', 'experienceFacts', 'experienceEvents'],
  ] as const)('stands before "At a glance", also when %s are asked for first', async (_, first, second) => {
    page(meta + DESCRIPTION);
    await run(first, WHERE, { [EVENTS]: answers([SOON], [OLD]) }, {}, [second]);
    await vi.waitFor(() => expect($$('.rn-about-panels > *')).toHaveLength(2));
    const order = $$('.rn-about-panels > *')
      .sort((a, b) => Number(a.style.order) - Number(b.style.order))
      .map((part) => part.classList[1]);
    expect(order).toEqual(['rn-events', 'rn-panel']);
  });

  it.each([
    [30_000, 'Next event'],
    [29_999, 'Happening now'],
  ])('counts an event that starts in %i ms as "%s"', async (ahead, text) => {
    await open(answers([event('6', 'Next', ahead, HOUR)], []));
    await vi.waitFor(() => expect(said()).toContain(text));
    expect($('.rn-next-event > span').title).toBe(moment(NOW + (text === 'Happening now' ? HOUR : ahead)));
  });

  it('adds nothing when turned off while Roblox is answering', async () => {
    const waiting: (() => void)[] = [];
    const { stop, errors } = await open(
      (call: Call) => new Promise((resolve) => waiting.push(() => resolve(answers([SOON], [OLD])(call)))),
    );
    await vi.waitFor(() => expect(waiting).toHaveLength(2));
    stop();
    for (const answer of waiting) answer();
    await pause();
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes everything away when turned off, also the open window and the clock', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { vault } = await open();
    await vi.waitFor(() => expect($$('.rn-events')).toHaveLength(1));
    byName('Past events').click();
    await vault.settings.update((saved) => ({ ...saved, experienceEvents: { on: false } }));
    await vi.waitFor(() => expect($$('.rn')).toHaveLength(0));
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['past', 'endsBefore'],
    ['coming', 'endsAfter'],
  ])('starts no clock when turned off while the %s ones are still on their way', async (_, slow) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { roblox, stop, errors } = await open((call: Call) =>
      call.url.searchParams.has(slow) ? new Promise(() => undefined) : answers([SOON], [OLD])(call),
    );
    await vi.waitFor(() => expect(roblox.to(EVENTS)).toHaveLength(2));
    await pause();
    stop();
    await pause();
    expect(vi.getTimerCount()).toBe(0);
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('leaves the keyboard on the link while the time to the same event goes by', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await open();
    await vi.waitFor(() => expect(said()).toBe('Next event in 2 days'));
    const link = $('.rn-next-event a');
    link.focus();
    vi.mocked(Date.now).mockReturnValue(NOW + DAY);
    vi.advanceTimersByTime(30_000);
    expect(said()).toBe('Next event tomorrow');
    expect($('.rn-next-event > span').title).toBe(moment(NOW + 2 * DAY));
    expect($('.rn-next-event a')).toBe(link);
    expect(document.activeElement).toBe(link);
    // Now it starts. It is still the same event.
    vi.mocked(Date.now).mockReturnValue(NOW + 2 * DAY);
    vi.advanceTimersByTime(30_000);
    expect(said()).toBe('Happening now');
    expect($('.rn-next-event > span').title).toBe(moment(NOW + 3 * DAY));
    expect(document.activeElement).toBe(link);
    expect($$('.rn-next-event svg')).toHaveLength(1);
  });

  it('keeps hostile titles as text', async () => {
    const title = '<img src=x onerror=alert(1)>';
    await open(answers([event('3', title, DAY, 2 * DAY)], [event('4', title, -2 * DAY, -DAY)]));
    await vi.waitFor(() => expect(textOf($('.rn-next-event a'))).toBe(title));
    byName('Past events').click();
    expect(textOf($('dialog article a'))).toBe(title);
    expect($$('.rn-events img, dialog img')).toHaveLength(0);
  });
});
