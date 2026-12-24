import { expect, it, vi } from 'vitest';
import { h } from '../../../src/core/dom.ts';
import { openSettings } from '../../../src/core/settings-page.ts';
import { whenVisible } from '../../../src/core/visible.ts';
import { FakeIntersections } from '../../support/setup.ts';

it('waits until the element is close to the screen', async () => {
  FakeIntersections.visible = false;
  const done = vi.fn();
  const element = h('div');
  void whenVisible(element, new AbortController().signal).then(done);
  FakeIntersections.show(element, false);
  await Promise.resolve();
  expect(done).not.toHaveBeenCalled();
  FakeIntersections.show(element);
  await Promise.resolve();
  expect(done).toHaveBeenCalledOnce();
  expect(FakeIntersections.all.size).toBe(0);
});

it('looks a little further than the screen', () => {
  const create = vi.spyOn(globalThis, 'IntersectionObserver');
  void whenVisible(h('div'), new AbortController().signal);
  expect(create.mock.calls[0]?.[1]).toEqual({ rootMargin: '300px' });
});

it('stops looking when the feature ends', () => {
  FakeIntersections.visible = false;
  const controller = new AbortController();
  void whenVisible(h('div'), controller.signal);
  expect(FakeIntersections.all.size).toBe(1);
  controller.abort();
  expect(FakeIntersections.all.size).toBe(0);
});

it('asks the background script to open the settings', () => {
  const send = vi.spyOn(chrome.runtime, 'sendMessage');
  openSettings();
  expect(send).toHaveBeenCalledWith('ronoscez:settings');
});
