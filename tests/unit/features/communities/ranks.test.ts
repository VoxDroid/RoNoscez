import { describe, expect, it, vi } from 'vitest';
import { $, $$, byName, page, run, signIn, textOf } from '../../../support/feature.ts';

const ROLES = 'groups /v1/groups/33/roles';
const MINE = 'groups /v1/users/7/groups/roles';
const role = (name: string, rank: number, memberCount?: number, isBase?: boolean) => ({ name, rank, memberCount, isBase });
const ROUTES = {
  [ROLES]: {
    roles: [
      role('Guest', 0, 0),
      role('Everyone', 1, 80, true),
      role('Fan', 1, 60),
      role('Staff', 100, 19),
      role('Owner', 255, 1),
    ],
  },
  [MINE]: { data: [{ group: { id: 33, name: 'Name', memberCount: 80 }, role: { name: 'Staff', rank: 100 } }] },
};
const rows = () => $$('dialog .rn-bar').map(textOf);

async function open(routes: Record<string, unknown> = {}, me = 7) {
  if (me) signIn(me);
  page('<div class="group-profile-header"></div>');
  return run('communityRanks', 'https://www.roblox.com/communities/33/Name', { ...ROUTES, ...routes });
}

describe('the ranks of a community', () => {
  it('lists them from the top, without visitors and without counting anybody twice', async () => {
    const { errors } = await open();
    await vi.waitFor(() => byName('3 ranks').click());
    expect(rows()).toEqual(['Owner 25511.3%', 'Staff 100 · you1923.8%', 'Fan 16075%']);
    expect($<HTMLMeterElement>('dialog meter').getAttribute('max')).toBe('60');
    expect(errors).toEqual([]);
  });

  it('leaves a huge rank off the scale, and does not call a few people nobody', async () => {
    await open({ [ROLES]: { roles: [role('Member', 1, 1_000_000), role('Staff', 100, 200), role('Owner', 255, 1)] } }, 0);
    await vi.waitFor(() => byName('3 ranks').click());
    expect(rows()).toEqual(['Owner 2551<0.1%', 'Staff 100200<0.1%', 'Member 11,000,000100%']);
    const meters = $$<HTMLMeterElement>('dialog meter');
    expect(meters.map((meter) => meter.getAttribute('max'))).toEqual(['200', '200', '200']);
    expect(meters.map((meter) => meter.classList.contains('rn-off-scale'))).toEqual([false, false, true]);
  });

  it('keeps a huge rank on the scale when the others have only a handful of people', async () => {
    await open({ [ROLES]: { roles: [role('Member', 1, 500), role('Admin', 100, 0), role('Owner', 255, 1)] } }, 0);
    await vi.waitFor(() => byName('3 ranks').click());
    const meters = $$<HTMLMeterElement>('dialog meter');
    expect(meters.map((meter) => meter.getAttribute('max'))).toEqual(['500', '500', '500']);
    expect(meters.map((meter) => meter.classList.contains('rn-off-scale'))).toEqual([false, false, false]);
  });

  it.each([
    [10, '10'],
    [9, '500'],
  ])('lets a rank with %i people set the scale of %s', async (next, max) => {
    await open({ [ROLES]: { roles: [role('Member', 1, 500), role('Owner', 255, next)] } }, 0);
    await vi.waitFor(() => byName('2 ranks').click());
    expect($<HTMLMeterElement>('dialog meter').getAttribute('max')).toBe(max);
  });

  it('keeps the base role when it is the only one', async () => {
    await open({ [ROLES]: { roles: [role('Member', 1, undefined, true)] } }, 0);
    await vi.waitFor(() => byName('1 rank').click());
    expect(rows()).toEqual(['Member 100%']);
  });

  it('adds nothing when Roblox lists none, and says nobody is you elsewhere', async () => {
    const { roblox } = await open({ [ROLES]: { roles: [] }, [MINE]: { data: [] } });
    await vi.waitFor(() => expect(roblox.calls).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect($$('.rn')).toHaveLength(0);
  });
});
