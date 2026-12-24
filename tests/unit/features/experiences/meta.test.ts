import { describe, expect, it, vi } from 'vitest';
import type { Context } from '../../../../src/core/runtime.ts';
import { ShapeError } from '../../../../src/core/schema.ts';
import { experienceMeta } from '../../../../src/features/experiences/meta.ts';
import { $$, page, run } from '../../../support/feature.ts';

const read = (attributes: string) => {
  const host = document.createElement('div');
  host.innerHTML = `<div ${attributes}></div>`;
  const first = async () => host.firstElementChild;
  return experienceMeta({ first, page: { kind: 'experience', id: 20 } } as unknown as Context<'quickJoin'>);
};

describe('experienceMeta', () => {
  it('turns the attributes that Roblox writes into numbers', async () => {
    await expect(
      read('data-universe-id="10" data-place-id="21" data-root-place-id="20" data-place-name="My Game" data-other="x"'),
    ).resolves.toEqual({ universeId: 10, placeId: 21, rootPlaceId: 20, placeName: 'My Game' });
  });

  it('does without a name', async () => {
    await expect(read('data-universe-id="10" data-place-id="20" data-root-place-id="20"')).resolves.toMatchObject({
      placeName: '',
    });
  });

  it.each([
    ['data-universe-id="abc" data-place-id="20" data-root-place-id="20"', '$.universeId'],
    ['data-universe-id="10" data-place-id="0" data-root-place-id="20"', '$.placeId'],
    ['data-universe-id="10" data-place-id="20" data-root-place-id="1.5"', '$.rootPlaceId'],
    ['data-universe-id="10" data-place-id="20"', '$.rootPlaceId'],
  ])('refuses ids that are no ids: %s', async (attributes, path) => {
    const failure = await read(attributes).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ShapeError);
    expect((failure as ShapeError).path).toBe(path);
  });

  it('adds nothing and reports it when the page has broken ids', async () => {
    page(
      '<div id="game-detail-meta-data" data-universe-id="nope" data-place-id="20" data-root-place-id="20"></div><div id="game-details-play-button-container"></div>',
    );
    const { errors, roblox } = await run('quickJoin', 'https://www.roblox.com/games/20/Game');
    await vi.waitFor(() => expect(errors).toHaveLength(1));
    expect(errors[0]).toBeInstanceOf(ShapeError);
    expect($$('.rn')).toHaveLength(0);
    expect(roblox.calls).toHaveLength(0);
  });

  it('does not take the ids of the experience that was open before', async () => {
    page('<div id="game-details-play-button-container"></div>');
    page('<div id="game-detail-meta-data" data-universe-id="1" data-place-id="2" data-root-place-id="2"></div>');
    const { roblox } = await run('quickJoin', 'https://www.roblox.com/games/20/Game');
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect($$('.rn-split')).toHaveLength(0);
    expect(roblox.calls).toHaveLength(0);
    document.querySelector('#game-detail-meta-data')?.remove();
    page('<div id="game-detail-meta-data" data-universe-id="10" data-place-id="21" data-root-place-id="20"></div>');
    await vi.waitFor(() => expect($$('.rn-split')).toHaveLength(1));
  });

  it('waits for Roblox to add the element', async () => {
    page('<div id="game-details-play-button-container"></div>');
    await run('quickJoin', 'https://www.roblox.com/games/20/Game');
    expect($$('.rn-split')).toHaveLength(0);
    page('<div id="game-detail-meta-data" data-universe-id="10" data-place-id="20" data-root-place-id="20"></div>');
    await vi.waitFor(() => expect($$('.rn-split')).toHaveLength(1));
  });
});
