import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PAUSE } from '../../../../src/ui/peek.ts';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { hover, joins } from '../home/fixtures.ts';

const HOME = 'https://www.roblox.com/home';
const ICONS = 'thumbnails /v1/batch';
const GROUP = 'groups /v1/groups/7';
const GAMES = 'games /v2/groups/7/games';
const ROLES = 'groups /v1/users/7/groups/roles';

const community = (extra: object = {}) => ({
  id: 7,
  name: 'Builders',
  memberCount: 45_600,
  description: 'We build.',
  owner: { userId: 1, displayName: 'Ann' },
  publicEntryAllowed: true,
  ...extra,
});
const work = (id: number, name: string, placeVisits: number) => ({
  id,
  name,
  rootPlace: { id: id * 10 },
  placeVisits,
  created: '2020-01-05T12:00:00Z',
  updated: '2020-01-05T12:00:00Z',
});
const MADE = { data: [work(1, 'Small', 1000), work(2, 'Tower', 2_500_000)], nextPageCursor: null };
const ROUTES = { [GROUP]: community(), [GAMES]: MADE };
const roles = (...ids: number[]) => ({ data: ids.map((id) => ({ group: { id, name: 'x' }, role: { name: 'Member' } })) });
const TILE =
  '<div id="content"><div class="base-tile"><a class="flex flex-col" href="/communities/7/Name" title="Name"><b>Name</b></a></div></div>';

const rest = () => vi.advanceTimersByTimeAsync(PAUSE + 50);
const read = () => $$('.rn-peek .rn-fact').map((fact) => [textOf($('dt', fact)), textOf($('dd', fact))].join(': '));
const actions = () => $$('.rn-peek-actions > *').map((each) => textOf(each));
const way = () => $<HTMLAnchorElement>('.rn-peek-actions > a');

beforeEach(() => {
  vi.useFakeTimers();
  page(TILE);
});

async function look(routes: Record<string, unknown> = {}) {
  const running = await run('communityPeek', HOME, { ...ROUTES, ...routes });
  hover($('#content b'));
  await rest();
  return running;
}

function late() {
  let answer: (value: unknown) => void = () => undefined;
  const route = () => new Promise((resolve) => (answer = resolve));
  return { route, answer: (value: unknown) => answer(value) };
}

describe('the card about a community', () => {
  it('marks its heading as one about a place, whose name streamer mode leaves readable', async () => {
    const community = late();
    await look({ [GROUP]: community.route });
    // Also while only what the page shows is there.
    expect($('.rn-peek-person').classList.contains('rn-peek-place')).toBe(true);
    community.answer(ROUTES[GROUP]);
    await vi.waitFor(() => expect(textOf($('.rn-peek-person p'))).toBe('By Ann'));
    expect($('.rn-peek-person').classList.contains('rn-peek-place')).toBe(true);
  });

  it('says who has it, what it is about and what it made', async () => {
    const { errors, roblox } = await look();
    expect(textOf($('.rn-peek-person strong'))).toBe('Builders');
    expect(textOf($('.rn-peek-person p'))).toBe('By Ann');
    expect(textOf($('.rn-peek-about'))).toBe('We build.');
    expect(read()).toEqual(['Members: 45.6K', 'Experiences: 2', 'Visits: 2.5M']);
    expect(roblox.to(ROLES)).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('plays the one with the most visits, and leads to its page to do the rest', async () => {
    const joined = joins();
    await look();
    byName('Play').click();
    expect(joined).toEqual([{ placeId: 20, serverId: null }]);
    expect(textOf($('.rn-peek-from'))).toBe('Tower2.5M visits');
    expect(way().getAttribute('href')).toBe('/communities/7/community');
    expect(actions()).toEqual(['Play', 'Open community']);
  });

  it('says so when nobody has it, and leaves out an empty description', async () => {
    await look({ [GROUP]: community({ owner: null, description: '' }) });
    expect(textOf($('.rn-peek-person p'))).toBe('Nobody owns it');
    expect($$('.rn-peek-about')).toHaveLength(0);
  });

  it.each([
    ['has made nothing', { data: [], nextPageCursor: null }, ['Experiences: 0', 'Visits: 0']],
    ['cannot be asked what it made', status(500), ['Experiences: –', 'Visits: –']],
  ])('offers nothing to play when it %s', async (_, made, numbers) => {
    const { errors } = await look({ [GAMES]: made });
    expect(read().slice(1)).toEqual(numbers);
    expect(actions()).toEqual(['Open community']);
    expect(errors).toEqual([]);
  });

  it('says what you are in it', async () => {
    signIn();
    await look({ [ROLES]: roles(3, 7) });
    expect(read()[3]).toBe('Your role: Member');
    expect(actions()).toEqual(['Play', 'Open community']);
  });

  it.each([
    ['anyone may join', true, 'Join on its page'],
    ['it has to let you in', false, 'Ask to join on its page'],
  ])('puts joining first when you are not in it and %s', async (_, publicEntryAllowed, label) => {
    signIn();
    await look({ [GROUP]: community({ publicEntryAllowed }), [ROLES]: roles(3) });
    expect(actions()).toEqual(['Play', label]);
    expect(way().className).toContain('rn-primary');
    expect(byName('Play').className).toContain('rn-standard');
    expect(read()).toHaveLength(3);
  });

  it('does not guess when Roblox does not say what you are in', async () => {
    signIn();
    const { errors } = await look({ [ROLES]: status(500) });
    expect(actions()).toEqual(['Play', 'Open community']);
    expect(errors).toEqual([]);
  });

  it('shows what there is while the rest is on its way, and keeps the picture and the keyboard', async () => {
    const games = late();
    await look({ [GAMES]: games.route, [ICONS]: { data: [] } });
    expect($$('.rn-peek .rn-wait')).toHaveLength(2);
    const icon = $('.rn-peek .rn-picture');
    way().focus();
    games.answer(MADE);
    await vi.advanceTimersByTimeAsync(50);
    expect(read().slice(1)).toEqual(['Experiences: 2', 'Visits: 2.5M']);
    expect($('.rn-peek .rn-picture')).toBe(icon);
    // Not the button that came before it, which would start an experience with the next press of Enter.
    expect(document.activeElement).toBe(way());
  });

  it('is there at once with the name and the picture on the tile, which stay', async () => {
    const src = 'https://tr.rbxcdn.com/180DAY-ab/150/150/Image/Webp/noFilter';
    $('#content a').insertAdjacentHTML('beforeend', `<img src="https://elsewhere.example/x.png"><img src="${src}">`);
    const answer = late();
    const { roblox } = await look({ [GROUP]: answer.route });
    expect(textOf($('.rn-peek strong'))).toBe('Name');
    const icon = $('.rn-peek .rn-picture img');
    expect(icon.getAttribute('src')).toBe(src);
    expect($$('.rn-peek .rn-wait')).toHaveLength(4);
    answer.answer(community());
    await vi.advanceTimersByTimeAsync(50);
    expect(textOf($('.rn-peek strong'))).toBe('Builders');
    expect($('.rn-peek .rn-picture img')).toBe(icon);
    // Only the experience that it is known for needs one.
    expect(roblox.to(ICONS)).toHaveLength(1);
  });

  it('waits for the name when the link does not have it', async () => {
    $('#content a').removeAttribute('title');
    const answer = late();
    await look({ [GROUP]: answer.route });
    expect($$('.rn-peek')).toHaveLength(0);
    answer.answer(community());
    await vi.advanceTimersByTimeAsync(50);
    expect(textOf($('.rn-peek strong'))).toBe('Builders');
  });

  it('shows nothing when the community cannot be read', async () => {
    const { errors } = await look({ [GROUP]: status(404) });
    expect($$('.rn-peek')).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it('keeps hostile names as text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    await look({
      [GROUP]: community({ name, description: name, owner: { userId: 1, displayName: name } }),
      [GAMES]: { data: [work(1, name, 1)], nextPageCursor: null },
      [ICONS]: { data: [] },
    });
    expect([textOf($('.rn-peek strong')), textOf($('.rn-peek-about')), textOf($('.rn-peek-from strong'))]).toEqual([
      name,
      name,
      name,
    ]);
    expect($$('.rn-peek img')).toHaveLength(0);
  });

  it.each(['/groups/7/Name', '/de/communities/7/Name'])('is for %s too', async (href) => {
    $('#content a').setAttribute('href', href);
    await look();
    expect($$('.rn-peek')).toHaveLength(1);
  });

  it.each(['game-creator', 'item-details-creator-container'])(
    'keeps off what is under the line of the creator (.%s)',
    async (line) => {
      $('#content').innerHTML = `<div class="${line}">By <a href="/communities/7/Name">Name</a></div>`;
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        if (this.matches('.rn-peek')) return new DOMRect(0, 0, 300, 200);
        if (this.matches(`.${line}`)) return new DOMRect(600, 150, 200, 20);
        return new DOMRect(620, 150, 40, 20);
      });
      await run('communityPeek', HOME, ROUTES);
      hover($('#content a'));
      await rest();
      // Beside the whole line, so that its words stay to be read.
      expect([$('.rn-peek').style.top, $('.rn-peek').style.left]).toEqual(['150px', '292px']);
    },
  );

  it('is not for your own list of communities, or for anything else', async () => {
    page(
      '<div id="content"><div class="groups-list-sidebar"><a id="mine" href="/communities/7/x">x</a></div><p id="text">x</p></div>',
    );
    const { roblox } = await run('communityPeek', HOME, ROUTES);
    for (const where of ['#mine', '#text']) {
      hover($(where));
      await rest();
    }
    expect($$('.rn-peek')).toHaveLength(0);
    expect(roblox.calls).toHaveLength(0);
  });

  it('is not for the links of its own page, but for others there', async () => {
    page('<div id="content"><a id="own" href="/communities/7/x#!/about">x</a><a id="other" href="/communities/8/y">y</a></div>');
    const other = { 'groups /v1/groups/8': community({ id: 8 }), 'games /v2/groups/8/games': MADE };
    await run('communityPeek', 'https://www.roblox.com/communities/7/x', { ...ROUTES, ...other });
    hover($('#own'));
    await rest();
    expect($$('.rn-peek')).toHaveLength(0);
    hover($('#other'));
    await rest();
    expect($$('.rn-peek')).toHaveLength(1);
  });

  it('says that there is more when a community made more than what was read', async () => {
    let next = 0;
    const endless = () => ({ data: [work(++next, `Work ${next}`, 1000)], nextPageCursor: `c${next}` });
    await look({ [GAMES]: endless });
    await vi.advanceTimersByTimeAsync(200);
    expect(read().slice(1)).toEqual(['Experiences: 10+', 'Visits: 10K+']);
  });

  it('goes when the feature is turned off, and nothing comes later', async () => {
    const games = late();
    const { stop, errors } = await look({ [GAMES]: games.route });
    stop();
    games.answer(MADE);
    await rest();
    expect($$('.rn-peek')).toHaveLength(0);
    expect(errors).toEqual([]);
  });
});
