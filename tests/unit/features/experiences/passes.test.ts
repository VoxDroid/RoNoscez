import { describe, expect, it, vi } from 'vitest';
import type { Pass } from '../../../../src/api/experiences.ts';
import { sortPasses, totals } from '../../../../src/features/experiences/passes.ts';
import { $, $$, byName, choose, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { FakeIntersections } from '../../../support/setup.ts';

const WHERE = 'https://www.roblox.com/games/20/Game';
const PASSES = 'apis /game-passes/v1/universes/10/game-passes';

const HTML = `
  <div id="game-detail-meta-data" data-universe-id="10" data-place-id="20" data-root-place-id="20" data-place-name="Game"></div>
  <div id="store" class="tab-pane"><p>Roblox</p></div>`;

const pass = (id: number, name: string, price: number | null, extra: Record<string, unknown> = {}) => ({
  id,
  displayName: name,
  price,
  isForSale: true,
  isOwned: false,
  created: `2024-01-0${(id % 9) + 1}T12:00:00Z`,
  ...extra,
});

const THREE = [
  pass(1, 'VIP', 500, { created: '2024-05-01T12:00:00Z' }),
  pass(2, 'Speed', 100, { created: '2025-05-01T12:00:00Z', isOwned: true }),
  pass(3, 'Mega', 1000, { created: '2023-05-01T12:00:00Z' }),
];

const facts = () => $$('.rn-passes .rn-fact').map((fact) => [textOf($('dt', fact)), textOf($('dd', fact))]);
const rows = () => $$('dialog article').map((row) => [textOf($('a', row)), textOf($('.rn-row-side', row))]);

async function open(routes: Record<string, unknown>) {
  page(HTML);
  return run('experiencePasses', WHERE, routes);
}

async function ready(passes: unknown[] = THREE) {
  const running = await open({ [PASSES]: { gamePasses: passes } });
  await vi.waitFor(() => expect(facts()).not.toEqual([]));
  return running;
}

describe('totals', () => {
  const list = (entries: [number | null, boolean][]) => entries.map(([price, isOwned]) => ({ price, isOwned }) as Pass);

  it('adds up all, owned and left', () => {
    expect(
      totals(
        list([
          [500, false],
          [100, true],
          [null, false],
          [null, true],
        ]),
      ),
    ).toEqual({ all: 600, owned: 100, left: 500 });
    expect(totals([])).toEqual({ all: 0, owned: 0, left: 0 });
    expect(totals(list([[50, true]]))).toEqual({ all: 50, owned: 50, left: 0 });
  });
});

describe('sortPasses', () => {
  const list = [
    { id: 1, price: 50, created: 2 },
    { id: 2, price: null, created: 3 },
    { id: 3, price: 10, created: 1 },
  ] as unknown as Pass[];
  const ids = (result: Pass[]) => result.map((entry) => entry.id);

  it.each([
    ['cheapest', [2, 3, 1]],
    ['dearest', [1, 3, 2]],
    ['newest', [2, 1, 3]],
  ] as const)('sorts %s', (sort, expected) => {
    expect(ids(sortPasses(list, sort))).toEqual(expected);
    expect(ids(list)).toEqual([1, 2, 3]);
  });
});

describe('experience passes', () => {
  it('sums up what the passes cost, at the top of the store', async () => {
    signIn();
    const { errors, roblox } = await ready();
    expect(facts()).toEqual([
      ['All passes', 'Robux 1,600'],
      ['You own', 'Robux 100'],
      ['Still to buy', 'Robux 1,500'],
    ]);
    expect(textOf($('.rn-passes h2'))).toBe('Passes');
    expect(textOf($('.rn-passes .rn-panel-detail'))).toBe('3');
    expect($('#store').firstElementChild?.classList.contains('rn-passes')).toBe(true);
    expect(roblox.to(PASSES)[0]?.url.searchParams.get('passView')).toBe('Full');
    expect(errors).toEqual([]);
  });

  it('stands right above the passes of Roblox, below what comes before those', async () => {
    page(`
      <div id="game-detail-meta-data" data-universe-id="10" data-place-id="20" data-root-place-id="20"></div>
      <div id="store" class="tab-pane"><div id="rbx-subscriptions-container"></div><div id="rbx-game-passes"></div></div>`);
    await run('experiencePasses', WHERE, { [PASSES]: { gamePasses: THREE } });
    await vi.waitFor(() => expect(facts()).not.toEqual([]));
    expect($('#rbx-game-passes').previousElementSibling).toBe($('.rn-passes'));
    expect($$('.rn-passes')).toHaveLength(1);
  });

  it('moves down to the passes of Roblox when those come later, and stays with them when drawn again', async () => {
    await ready();
    expect($('#store').firstElementChild).toBe($('.rn-passes'));
    for (let drawn = 0; drawn < 2; drawn++) {
      document.querySelector('#rbx-game-passes')?.remove();
      $('#store').insertAdjacentHTML('beforeend', '<div id="rbx-subscriptions-container"></div><div id="rbx-game-passes"></div>');
      await vi.waitFor(() => expect($('#rbx-game-passes').previousElementSibling).toBe($('.rn-passes')));
    }
    expect($$('.rn-passes')).toHaveLength(1);
    expect(facts()).not.toEqual([]);
  });

  it('does not come back with the passes of Roblox when there is nothing to sum up', async () => {
    const { roblox } = await open({ [PASSES]: { gamePasses: [] } });
    await vi.waitFor(() => expect(roblox.to(PASSES)).toHaveLength(1));
    await vi.waitFor(() => expect($$('.rn-passes')).toHaveLength(0));
    $('#store').insertAdjacentHTML('beforeend', '<div id="rbx-game-passes"></div>');
    await new Promise((resolve) => setTimeout(resolve));
    expect($$('.rn-passes')).toHaveLength(0);
  });

  it('holds about the room of the finished panel while it loads', async () => {
    const { roblox } = await open({ [PASSES]: () => new Promise(() => undefined) });
    await vi.waitFor(() => expect(roblox.to(PASSES)).toHaveLength(1));
    expect($('.rn-passes [role=status]').children).toHaveLength(1);
  });

  it.each([
    ['one that is no longer sold', [pass(4, 'Old', null, { isForSale: false, isOwned: true })], '1'],
    ['one that costs nothing', [pass(4, 'Gift', 0, { isOwned: true })], '1'],
    ['one that is sold, and one that is not', [pass(4, 'Old', null, { isOwned: true }), THREE[1]], 'Robux 100'],
    ['none', [], 'Robux 0'],
  ])('says what you own, also when that is %s', async (_, more, owned) => {
    signIn();
    await ready([THREE[0], ...more]);
    expect(facts()[1]).toEqual(['You own', owned]);
  });

  it('does not make passes that nobody can buy look free', async () => {
    signIn();
    await ready([1, 2].map((id) => pass(id, 'Old', null, { isForSale: false, isOwned: true })));
    expect(facts()).toEqual([
      ['All passes', 'Not for sale'],
      ['You own', '2'],
    ]);
  });

  it('knows nothing about what a signed out visitor owns', async () => {
    await ready();
    expect(facts()).toEqual([['All passes', 'Robux 1,600']]);
  });

  it('counts passes that are for sale or owned, and skips broken ones', async () => {
    signIn();
    await ready([
      pass(1, 'Gone', 999, { isForSale: false }),
      pass(2, 'Mine', 40, { isForSale: false, isOwned: true }),
      pass(3, 'Sale', 2),
      { id: 4, displayName: 'No date' },
    ]);
    expect(textOf($('.rn-passes .rn-panel-detail'))).toBe('2');
    expect(facts()[0]).toEqual(['All passes', 'Robux 42']);
  });

  it('follows the list to its next page', async () => {
    const { roblox } = await open({
      [PASSES]: ({ url }: { url: URL }) =>
        url.searchParams.get('pageToken') === 'two'
          ? { gamePasses: [pass(2, 'B', 2)], nextPageToken: '' }
          : { gamePasses: [pass(1, 'A', 1)], nextPageToken: 'two' },
    });
    await vi.waitFor(() => expect(facts()).toEqual([['All passes', 'Robux 3']]));
    expect(roblox.to(PASSES)).toHaveLength(2);
  });

  it('lists every pass in a dialog, sorted the way you choose', async () => {
    await ready();
    byName('See all').click();
    expect(textOf($('dialog h2'))).toBe('Passes');
    expect(rows()).toEqual([
      ['Speed', 'Owned'],
      ['VIP', 'Robux 500'],
      ['Mega', 'Robux 1,000'],
    ]);
    expect($('dialog article a').getAttribute('href')).toBe('/game-pass/2/pass');
    // A long name is cut off, and the hint has all of it.
    expect($('dialog article a').title).toBe('Speed');
    choose('Sort by', 'dearest');
    expect(rows().map(([name]) => name)).toEqual(['Mega', 'VIP', 'Speed']);
    choose('Sort by', 'newest');
    expect(rows().map(([name]) => name)).toEqual(['Speed', 'VIP', 'Mega']);
    byName('Close').click();
    expect($$('dialog')).toHaveLength(0);
  });

  it('writes a pass without a price as 0', async () => {
    await ready([pass(1, 'Odd', null)]);
    byName('See all').click();
    expect(rows()).toEqual([['Odd', 'Robux 0']]);
  });

  it('shows twenty rows at first', async () => {
    await ready(Array.from({ length: 23 }, (_, index) => pass(index + 1, `P${index + 1}`, index + 1)));
    byName('See all').click();
    expect(rows()).toHaveLength(20);
    byName('Show more', $('dialog')).click();
    expect(rows()).toHaveLength(23);
  });

  it('keeps a hostile name as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await ready([pass(1, name, 1)]);
    byName('See all').click();
    expect(rows()[0]?.[0]).toBe(name);
    expect($$('dialog article img')).toHaveLength(0);
  });

  it.each([
    ['an empty list', []],
    ['only passes that nobody can buy', [pass(1, 'Gone', 5, { isForSale: false })]],
  ])('leaves it to Roblox to say that there are none for %s', async (_, passes) => {
    let asked = false;
    const answer = () => {
      asked = true;
      return { gamePasses: passes };
    };
    await open({ [PASSES]: answer });
    await vi.waitFor(() => expect(asked).toBe(true));
    await vi.waitFor(() => expect($$('.rn-passes')).toHaveLength(0));
  });

  it('offers another try after an error', async () => {
    let down = true;
    await open({ [PASSES]: () => (down ? status(500) : { gamePasses: THREE }) });
    await vi.waitFor(() => expect($$('.rn-passes [role=alert]')).toHaveLength(1));
    expect($$('.rn-passes .rn-panel-actions button')).toHaveLength(0);
    down = false;
    byName('Try again').click();
    await vi.waitFor(() => expect(facts()).toEqual([['All passes', 'Robux 1,600']]));
  });

  it('asks you to sign in when Roblox wants that', async () => {
    await open({ [PASSES]: status(401) });
    await vi.waitFor(() => expect(textOf($('.rn-passes [role=alert]'))).toBe('Sign in to Roblox to see this.'));
  });

  it('asks for nothing until the store is near the screen', async () => {
    FakeIntersections.visible = false;
    const { roblox } = await open({ [PASSES]: { gamePasses: THREE } });
    await vi.waitFor(() => expect($$('.rn-passes')).toHaveLength(1));
    expect(roblox.calls).toHaveLength(0);
    FakeIntersections.show($('.rn-passes'));
    await vi.waitFor(() => expect(facts()).toHaveLength(1));
  });

  it('leaves nothing behind when the page is left during a request', async () => {
    let answer: (result: unknown) => void = () => undefined;
    const { roblox, stop, errors } = await open({
      [PASSES]: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    await vi.waitFor(() => expect(roblox.to(PASSES)).toHaveLength(1));
    stop();
    answer({ gamePasses: THREE });
    await new Promise((resolve) => setTimeout(resolve));
    expect($$('.rn')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('takes the panel and the open dialog away when turned off', async () => {
    const { vault } = await ready();
    byName('See all').click();
    await vault.settings.update((saved) => ({ ...saved, experiencePasses: { on: false } }));
    expect($$('.rn')).toHaveLength(0);
    expect($$('dialog')).toHaveLength(0);
  });
});

it('says that there are more passes than it has read', async () => {
  let page = 0;
  await open({ [PASSES]: () => ({ gamePasses: [pass(++page, 'P', 5)], nextPageToken: `next-${page}` }) });
  await vi.waitFor(() => expect(textOf($('.rn-passes .rn-panel-detail'))).toMatch(/^\d+\+$/));
  // The "+" belongs to the number, or it falls out of line beside an amount.
  expect(textOf($('.rn-passes .rn-fact .rn-amount'))).toMatch(/^Robux [\d,]+\+$/);
});

it('says that you own at least so many, when those that you own cost nothing any more and there are more passes', async () => {
  signIn();
  let page = 0;
  const own = () => pass(++page, 'P', null, { isForSale: false, isOwned: true });
  await open({ [PASSES]: () => ({ gamePasses: [own()], nextPageToken: `next-${page}` }) });
  await vi.waitFor(() => expect(facts()[1]?.[1]).toMatch(/^\d+\+$/));
});
