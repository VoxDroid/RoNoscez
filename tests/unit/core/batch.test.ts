import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Batch } from '../../../src/core/batch.ts';

beforeEach(() => {
  vi.useFakeTimers();
});

const squares = () => vi.fn(async (keys: number[]) => new Map(keys.filter((key) => key < 100).map((key) => [key, key * key])));

describe('Batch', () => {
  it('puts lookups made close together into one request', async () => {
    const load = squares();
    const batch = new Batch(load, 50, 1000);
    const answers = Promise.all([batch.get(2), batch.get(3), batch.get(2)]);
    expect(load).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(16);
    expect(await answers).toEqual([4, 9, 4]);
    expect(load.mock.calls).toEqual([[[2, 3]]]);
  });

  it('remembers an answer for as long as it was told to', async () => {
    const load = squares();
    const batch = new Batch(load, 50, 1000, 5);
    const ask = async (key: number) => {
      const answer = batch.get(key);
      await vi.advanceTimersByTimeAsync(5);
      return answer;
    };
    expect(await ask(3)).toBe(9);
    await vi.advanceTimersByTimeAsync(990);
    expect(await ask(3)).toBe(9);
    expect(load).toHaveBeenCalledOnce();
    expect(await ask(3)).toBe(9);
    expect(load).toHaveBeenCalledTimes(2);
  });

  // A picture that is still being made has no address yet. It may have one the next time.
  it('asks again for what had no answer', async () => {
    const load = squares();
    const batch = new Batch(load, 50, 1000);
    for (let times = 1; times <= 2; times++) {
      const answer = batch.get(500);
      await vi.advanceTimersByTimeAsync(16);
      expect(await answer).toBeNull();
      expect(load).toHaveBeenCalledTimes(times);
    }
  });

  it('forgets the oldest answers when there are very many', async () => {
    const load = vi.fn(async (keys: number[]) => new Map(keys.map((key) => [key, key])));
    const batch = new Batch(load, 5000, 100_000);
    const all = Promise.all(Array.from({ length: 1001 }, (_, key) => batch.get(key)));
    await vi.advanceTimersByTimeAsync(16);
    await all;
    void batch.get(1);
    await vi.advanceTimersByTimeAsync(16);
    expect(load).toHaveBeenCalledOnce();
    void batch.get(0);
    await vi.advanceTimersByTimeAsync(16);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('leaves a newer answer alone when an older one turns out to be empty', async () => {
    const answers: ((value: Map<number, number>) => void)[] = [];
    const load = vi.fn(() => new Promise<Map<number, number>>((resolve) => answers.push(resolve)));
    const batch = new Batch<number, number>(load, 50, 20, 5);
    const older = batch.get(1);
    await vi.advanceTimersByTimeAsync(25);
    const newer = batch.get(1);
    await vi.advanceTimersByTimeAsync(5);
    answers[1]?.(new Map([[1, 1]]));
    answers[0]?.(new Map());
    expect(await Promise.all([older, newer])).toEqual([null, 1]);
    expect(await batch.get(1)).toBe(1);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('goes right away when the request is full, and the old timer does no harm', async () => {
    const load = squares();
    const batch = new Batch(load, 2, 1000);
    const answers = Promise.all([batch.get(1), batch.get(2)]);
    expect(load).toHaveBeenCalledOnce();
    expect(await answers).toEqual([1, 4]);
    await vi.advanceTimersByTimeAsync(16);
    expect(load).toHaveBeenCalledOnce();
  });

  it('tells everyone about a failure and asks again the next time', async () => {
    const load = squares();
    load.mockRejectedValueOnce(new Error('down'));
    const batch = new Batch(load, 50, 1000);
    const answers = Promise.allSettled([batch.get(1), batch.get(2)]);
    await vi.advanceTimersByTimeAsync(16);
    expect((await answers).map((answer) => answer.status)).toEqual(['rejected', 'rejected']);
    const again = batch.get(1);
    await vi.advanceTimersByTimeAsync(16);
    expect(await again).toBe(1);
  });
});
