import { describe, expect, it, vi } from 'vitest';
import { $$, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';

const BADGE = 'badges /v1/badges/3';
const DATES = 'badges /v1/users/7/badges/awarded-dates';
const badge = (extra: object = {}) => ({
  id: 3,
  displayName: 'First',
  enabled: true,
  created: '2024-01-02T12:00:00Z',
  statistics: { pastDayAwardedCount: 12, awardedCount: 3400, winRatePercentage: 0.125 },
  ...extra,
});
const facts = () => $$('.rn-badge-facts .rn-fact').map(textOf);

async function open(routes: Record<string, unknown>) {
  page('<div id="item-container"><div class="top-section"></div></div>');
  return run('badgeFacts', 'https://www.roblox.com/badges/3/First', routes);
}

describe('badge details', () => {
  it('says how rare a badge is', async () => {
    const { roblox } = await open({ [BADGE]: badge() });
    await vi.waitFor(() =>
      expect(facts()).toEqual(['Win rate12.5%', 'Times won3,400', 'Won in the last day12', 'CreatedJan 2, 2024']),
    );
    expect(roblox.calls).toHaveLength(1);
  });

  it('says when you won it, and when nobody can any more', async () => {
    signIn();
    await open({ [BADGE]: badge({ enabled: false }), [DATES]: { data: [{ badgeId: 3, awardedDate: '2025-02-03T12:00:00Z' }] } });
    await vi.waitFor(() => expect(facts()[0]).toBe('You won itFeb 3, 2025'));
    expect(facts().at(-1)).toBe('StatusCan no longer be won');
  });

  it('leaves out what you did not win', async () => {
    signIn();
    await open({ [BADGE]: badge(), [DATES]: { data: [] } });
    await vi.waitFor(() => expect(facts()).toHaveLength(4));
  });

  it('shows the rest when Roblox does not say when you won it', async () => {
    signIn();
    const { errors } = await open({ [BADGE]: badge(), [DATES]: status(401) });
    await vi.waitFor(() => expect(facts()).toHaveLength(4));
    expect(errors).toEqual([]);
  });

  it('does not hide a mistake of our own', async () => {
    signIn();
    page('');
    const { api } = await run('badgeFacts', 'https://www.roblox.com/badges/3/First', { [BADGE]: badge() });
    vi.spyOn(api.experiences, 'badgeDates').mockRejectedValue(new Error('ours'));
    page('<div id="item-container"><div class="top-section"></div></div>');
    await vi.waitFor(() => expect($$('.rn-badge-facts [role=alert]')).toHaveLength(1));
  });

  it('says so when Roblox does not answer', async () => {
    await open({ [BADGE]: status(404) });
    await vi.waitFor(() => expect($$('.rn-badge-facts [role=alert]')).toHaveLength(1));
  });
});
