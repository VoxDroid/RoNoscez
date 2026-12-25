import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FEATURE_IDS, type FeatureId } from '../../../src/catalog.ts';
import { h } from '../../../src/core/dom.ts';
import { matchPage } from '../../../src/core/router.ts';
import { type Context, type Features, Runtime } from '../../../src/core/runtime.ts';
import { Settings } from '../../../src/core/settings.ts';
import { createVault, type Vault } from '../../../src/core/vault.ts';
import { AWAY, Watcher } from '../../../src/core/watch.ts';
import { FakeStorage } from '../../support/chrome.ts';
import { FakeRoblox, fakeApi } from '../../support/roblox.ts';

type AnyRun = (context: Context<FeatureId>) => void | Promise<void>;
const at = (path: string) => matchPage(`https://www.roblox.com${path}`);
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

let vault: Vault;
let end: AbortController;
beforeEach(() => {
  vault = createVault(new FakeStorage().area);
  end = new AbortController();
});

async function start(path: string, code: Partial<Record<FeatureId, AnyRun>>) {
  const report = vi.fn();
  const settings = await new Settings(vault.settings).load();
  const features = Object.fromEntries(FEATURE_IDS.map((id) => [id, code[id] ?? (() => undefined)])) as unknown as Features;
  const runtime = new Runtime({ api: fakeApi(new FakeRoblox()), vault, watcher: new Watcher(), features, settings, report });
  runtime.start(at(path), end.signal);
  return { runtime, report, settings };
}

describe('what runs where', () => {
  it('runs what belongs to the page and is switched on', async () => {
    const { runtime } = await start('/games/1/x', {});
    expect(runtime.running).toContain('experienceFacts');
    expect(runtime.running).toContain('palette');
    expect(runtime.running).not.toContain('profileFacts');
    expect(runtime.running).not.toContain('theme');
  });

  it('starts again on another page, and keeps what runs everywhere', async () => {
    const facts = vi.fn();
    const palette = vi.fn();
    const { runtime } = await start('/games/1/x', { experienceFacts: facts, palette });
    runtime.go(at('/games/1/other-name'));
    expect(facts).toHaveBeenCalledOnce();
    runtime.go(at('/games/2/x'));
    expect(facts).toHaveBeenCalledTimes(2);
    expect(facts.mock.calls[0]?.[0].signal.aborted).toBe(true);
    expect(facts.mock.calls[1]?.[0].signal.aborted).toBe(false);
    expect(facts.mock.calls[1]?.[0].page).toEqual({ kind: 'experience', id: 2 });
    runtime.go(at('/home'));
    expect(runtime.running).not.toContain('experienceFacts');
    expect(palette).toHaveBeenCalledOnce();
    expect(palette.mock.calls[0]?.[0].signal.aborted).toBe(false);
  });

  it('lets a feature ask whether another one is on', async () => {
    let isOn: Context<FeatureId>['isOn'] = () => false;
    const { settings } = await start('/games/1/x', {
      palette: (context) => {
        isOn = context.isOn;
      },
    });
    expect([isOn('hiddenExperiences'), isOn('theme')]).toEqual([true, false]);
    await settings.set('hiddenExperiences', 'on', false);
    expect(isOn('hiddenExperiences')).toBe(false);
  });

  it('follows the settings at once, for the feature that changed only', async () => {
    const theme = vi.fn();
    const palette = vi.fn();
    const { runtime, settings } = await start('/home', { theme, palette });
    await settings.set('theme', 'on', true);
    expect(theme).toHaveBeenCalledOnce();
    await settings.set('theme', 'accent', '#ff0000');
    expect(theme.mock.calls[0]?.[0].signal.aborted).toBe(true);
    expect(theme.mock.calls[1]?.[0].options.accent).toBe('#ff0000');
    await settings.set('theme', 'on', false);
    expect(runtime.running).not.toContain('theme');
    expect(palette).toHaveBeenCalledOnce();
  });

  it('ends what follows a card once that has left the page for good', async () => {
    let now = 1e12;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const card = h('li', {}, h('a', { href: '/users/5/profile' }));
    document.body.append(card);
    let here: AbortSignal | undefined;
    await start('/home', {
      palette: ({ follow }) => {
        follow(card, (_, signal) => {
          here = signal;
        });
      },
    });
    expect(here?.aborted).toBe(false);
    card.remove();
    await settle();
    now += AWAY;
    document.body.append(h('i', {}));
    await settle();
    expect(here?.aborted).toBe(true);
  });

  it('stops everything at the end', async () => {
    const palette = vi.fn();
    const { runtime } = await start('/home', { palette });
    end.abort();
    expect(runtime.running).toEqual([]);
    expect(palette.mock.calls[0]?.[0].signal.aborted).toBe(true);
  });
});

describe('when a feature breaks', () => {
  it('reports it and leaves the others alone', async () => {
    const now = new Error('now');
    const later = new Error('later');
    const inside = new Error('inside');
    const { report, runtime } = await start('/home', {
      palette: () => {
        throw now;
      },
      pins: async () => {
        throw later;
      },
      cardPeek: ({ each }) =>
        each('.x', () => {
          throw inside;
        }),
    });
    document.body.append(h('i', { class: 'x' }));
    await settle();
    expect(report.mock.calls).toEqual(
      expect.arrayContaining([
        ['palette', now],
        ['pins', later],
        ['cardPeek', inside],
      ]),
    );
    expect(report).toHaveBeenCalledTimes(3);
    expect(runtime.running).toContain('cardActions');
  });

  it('says nothing about work that was given up on purpose', async () => {
    const { report, runtime } = await start('/games/1/x', {
      experienceFacts: ({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
    });
    runtime.go(at('/home'));
    await settle();
    expect(report).not.toHaveBeenCalled();
  });
});

describe('the tools of a feature', () => {
  it('puts something in the page and takes it out again', async () => {
    document.body.append(h('div', { class: 'home' }));
    const node = h('p');
    const { runtime } = await start('/games/1/x', {
      experienceFacts: async ({ first, place }) => void place(node, 'append', await first('.home')),
    });
    await settle();
    expect(node.parentElement?.className).toBe('home');
    document.querySelector('.home')?.replaceWith(h('div', { class: 'home', id: 'new' }));
    await settle();
    expect(node.parentElement?.id).toBe('new');
    runtime.go(at('/home'));
    expect(node.isConnected).toBe(false);
  });

  it('first never goes on after the feature ended', async () => {
    const after = vi.fn();
    const { runtime } = await start('/games/1/x', {
      experienceFacts: async ({ first }) => {
        await first('.never');
        after();
      },
    });
    runtime.go(at('/home'));
    document.body.append(h('i', { class: 'never' }));
    await settle();
    expect(after).not.toHaveBeenCalled();
  });
});
