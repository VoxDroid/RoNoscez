import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Batch } from '../../../src/core/batch.ts';

beforeEach(() => {
  vi.useFakeTimers();
});

const squares = () => vi.fn(async (keys: number[]) => new Map(keys.filter((key) => key < 100).map((key) => [key, key * key])));

describe('Batch', () => {
  it('puts lookups made close together into one request', async () => {
    const load = squares();
    const batch = new Batch(load, 50);
    const answers = Promise.all([batch.get(2), batch.get(3), batch.get(2)]);
    expect(load).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(16);
    expect(await answers).toEqual([4, 9, 4]);
    expect(load.mock.calls).toEqual([[[2, 3]]]);
  });

  it('remembers answers, also when there is none', async () => {
    const load = squares();
    const batch = new Batch(load, 50, 5);
    const first = batch.get(500);
    await vi.advanceTimersByTimeAsync(5);
    expect(await first).toBeNull();
    expect(await batch.get(500)).toBeNull();
    expect(load).toHaveBeenCalledOnce();
  });

  it('goes right away when the request is full, and the old timer does no harm', async () => {
    const load = squares();
    const batch = new Batch(load, 2);
    const answers = Promise.all([batch.get(1), batch.get(2)]);
    expect(load).toHaveBeenCalledOnce();
    expect(await answers).toEqual([1, 4]);
    await vi.advanceTimersByTimeAsync(16);
    expect(load).toHaveBeenCalledOnce();
  });

  it('tells everyone about a failure and asks again the next time', async () => {
    const load = squares();
    load.mockRejectedValueOnce(new Error('down'));
    const batch = new Batch(load, 50);
    const answers = Promise.allSettled([batch.get(1), batch.get(2)]);
    await vi.advanceTimersByTimeAsync(16);
    expect((await answers).map((answer) => answer.status)).toEqual(['rejected', 'rejected']);
    const again = batch.get(1);
    await vi.advanceTimersByTimeAsync(16);
    expect(await again).toBe(1);
  });
});
