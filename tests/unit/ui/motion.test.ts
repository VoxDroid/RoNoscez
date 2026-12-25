import { beforeEach, describe, expect, it, vi } from 'vitest';
import { h } from '../../../src/core/dom.ts';
import { gone, leave, slide } from '../../../src/ui/motion.ts';

let part: HTMLElement;

beforeEach(() => {
  part = h('div');
  document.body.append(part);
});

describe('leaving', () => {
  it('is over at once when nothing moves', () => {
    leave(part);
    expect(part.className).toBe('rn-leaving');
    expect(part.isConnected).toBe(false);
  });

  it('waits for what moves, even when that is stopped', async () => {
    let stop: (error: Error) => void = () => undefined;
    const finished = new Promise((_, reject) => {
      stop = reject;
    });
    part.getAnimations = () => [{ finished } as Animation];
    gone(part);
    expect(part.isConnected).toBe(true);
    stop(new Error('cancelled'));
    await vi.waitFor(() => expect(part.isConnected).toBe(false));
  });
});

describe('taking away in another way', () => {
  it.each([leave, gone])('leaves the node to the one who knows how (%o)', async (away) => {
    const remove = vi.fn();
    away(part, remove);
    expect(remove).toHaveBeenCalledOnce();
    let finish: () => void = () => undefined;
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    part.getAnimations = () => [{ finished } as unknown as Animation];
    away(part, remove);
    expect(remove).toHaveBeenCalledOnce();
    finish();
    await vi.waitFor(() => expect(remove).toHaveBeenCalledTimes(2));
    expect(part.isConnected).toBe(true);
  });
});

describe('sliding', () => {
  let left = 0;
  let top = 0;
  const cancel = vi.fn();
  const animate = vi.fn((_frames: unknown, _timing: unknown) => ({ cancel }));

  beforeEach(() => {
    left = 100;
    top = 0;
    cancel.mockClear();
    animate.mockClear();
    part.animate = animate as never;
    part.getBoundingClientRect = () => new DOMRect(left, top);
  });

  const to = (next: number) =>
    slide([part], () => {
      left = next;
    });

  it('starts where the part was', () => {
    to(40);
    expect(animate).toHaveBeenCalledExactlyOnceWith([{ translate: '60px 0px' }, { translate: '0px 0px' }], {
      duration: 260,
      easing: 'cubic-bezier(0.2, 0, 0, 1)',
    });
  });

  it('goes up and down only when that is wanted', () => {
    const down = (wanted: boolean) =>
      slide(
        [part],
        () => {
          top += 30;
        },
        wanted,
      );
    down(false);
    expect(animate).not.toHaveBeenCalled();
    down(true);
    expect(animate).toHaveBeenCalledExactlyOnceWith([{ translate: '0px -30px' }, { translate: '0px 0px' }], expect.anything());
  });

  it('does nothing for a part that is not in the page any more', () => {
    slide([part], () => {
      part.remove();
      left = 0;
    });
    expect(animate).not.toHaveBeenCalled();
  });

  it('does nothing for a part that stays', () => {
    to(100);
    expect(animate).not.toHaveBeenCalled();
  });

  it('ends the move before, once the part is where it was at that moment', () => {
    to(40);
    expect(cancel).not.toHaveBeenCalled();
    to(100);
    expect(cancel).toHaveBeenCalledOnce();
    expect(animate).toHaveBeenLastCalledWith([{ translate: '-60px 0px' }, { translate: '0px 0px' }], expect.anything());
  });

  it('only makes the change for people who asked for less motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    to(40);
    expect(left).toBe(40);
    expect(animate).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
