import { describe, expect, it } from 'vitest';
import { gone, MINUTE, setup } from './harness.ts';

const SORTS = 'apis /explore-api/v1/get-sorts';
const game = (universeId: number, extra: Record<string, unknown> = {}) => ({
  universeId,
  rootPlaceId: universeId * 10,
  name: `Game ${universeId}`,
  ...extra,
});

/** Answers one page for each list of charts, with a token to the one after it. */
const pages =
  (...all: unknown[][]) =>
  (call: { url: URL }) => {
    const at = Number(call.url.searchParams.get('sortsPageToken') ?? 0);
    return { sorts: all[at], nextSortsPageToken: at + 1 < all.length ? String(at + 1) : '' };
  };

describe('all charts', () => {
  it('follows the pages to their end, for the device and country asked for', async () => {
    const { api, roblox } = setup({ [SORTS]: pages([{ sortId: 'a', games: [] }], [{ sortId: 'b' }]) });
    expect((await api.charts.all('phone', 'de')).map(({ sortId }) => sortId)).toEqual(['a', 'b']);
    expect(roblox.calls.map(({ url }) => Object.fromEntries(url.searchParams))).toEqual([
      { sessionId: '00000000-0000-4000-8000-000000000000', device: 'phone', country: 'de' },
      { sessionId: '00000000-0000-4000-8000-000000000000', device: 'phone', country: 'de', sortsPageToken: '1' },
    ]);
  });

  it('stops after ten pages', async () => {
    const { api, asked } = setup({
      [SORTS]: (call: { url: URL }) => ({
        sorts: [],
        nextSortsPageToken: `${Number(call.url.searchParams.get('sortsPageToken') ?? 0) + 1}`,
      }),
    });
    await api.charts.all('computer', 'all');
    expect(asked()).toHaveLength(10);
  });

  it('fills in what is left out, and drops what cannot be an experience', async () => {
    const { api } = setup({
      [SORTS]: { sorts: [{ sortId: 'a', games: [game(1), { name: 'No numbers' }] }, { sortDisplayName: 'No id' }] },
    });
    expect(await api.charts.all('computer', 'all')).toEqual([
      {
        sortId: 'a',
        sortDisplayName: '',
        games: [
          {
            ...game(1),
            playerCount: 0,
            totalUpVotes: 0,
            totalDownVotes: 0,
            genreL1: '',
            ageRecommendationDisplayName: '',
            isSponsored: false,
          },
        ],
      },
    ]);
  });

  it('is kept for five minutes', async () => {
    const { api, asked, wait } = setup({ [SORTS]: { sorts: [] } });
    await api.charts.all('computer', 'all');
    wait(5 * MINUTE - 1);
    await api.charts.all('computer', 'all');
    expect(asked()).toHaveLength(1);
    wait(1);
    await api.charts.all('computer', 'all');
    expect(asked()).toHaveLength(2);
  });

  it('asks nothing for somebody who has left', async () => {
    const { api, asked } = setup({});
    await expect(api.charts.all('computer', 'all', gone())).rejects.toMatchObject({ name: 'AbortError' });
    expect(asked()).toEqual([]);
  });
});
