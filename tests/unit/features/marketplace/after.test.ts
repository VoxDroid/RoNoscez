import { describe, expect, it, vi } from 'vitest';
import { createVault } from '../../../../src/core/vault.ts';
import { priceIn } from '../../../../src/features/marketplace/after.ts';
import { $, $$, page, run, signIn, textOf } from '../../../support/feature.ts';
import { status } from '../../../support/roblox.ts';
import { pause } from './fixtures.ts';

const HOME = 'https://www.roblox.com/home';
const BALANCE = 'economy /v1/users/*/currency';

const amount = (text: string, sign = 'icon-regular-robux') => `<span><i class="${sign}"></i><span>${text}</span></span>`;
const crossed = (text: string) => `<span style="text-decoration: line-through;">${amount(text)}</span>`;
/** The window in which something is bought, as Roblox builds it. */
const dialog = (inside: string) =>
  `<div role="dialog"><div id="rbx-unified-purchase-heading">Buy Item</div>
   <div><div class="unified-modal-thumbnail-container"></div><div class="details"><b>Fine Hat</b>${inside}</div></div></div>`;
const lines = () => $$('.rn-balance-after').map(textOf);
const turnOff = () => createVault(chrome.storage.local).settings.update((saved) => ({ ...saved, balanceAfter: { on: false } }));

/** `answer` is what Roblox says about the balance: a number of Robux, a failure, or a function for both. */
async function open(inside = amount('250'), answer: unknown = 1000) {
  signIn(7);
  const route = typeof answer === 'number' ? { robux: answer } : answer;
  const running = await run('balanceAfter', HOME, { [BALANCE]: route });
  page(dialog(inside));
  return running;
}

describe('the price in the window', () => {
  const read = (inside: string) => {
    document.body.innerHTML = `<div id="x">${inside}</div>`;
    return priceIn($('#x'));
  };

  it.each([
    ['one price', amount('250'), 250],
    ['the older sign', amount('250', 'icon-robux-16x16'), 250],
    ['thousands', amount(' 12,345 '), 12_345],
    ['a crossed out one before it', crossed('500') + amount('250'), 250],
    ['one crossed out with s', `<s>${amount('500')}</s>${amount('250')}`, 250],
    ['one crossed out with del', `<del>${amount('500')}</del>${amount('250')}`, 250],
    ['a sign with nothing after it first', `<span><i class="icon-regular-robux"></i></span>${amount('70')}`, 70],
  ])('is read with %s', (_, inside, price) => {
    expect(read(inside)).toBe(price);
  });

  it.each([
    ['there is no sign', '<span>250</span>'],
    ['everything is crossed out', crossed('500')],
    ['it is rounded', amount('1.2K')],
    ['it is a word', amount('Free')],
    ['the rounded one comes before an exact one', amount('1K+') + amount('250')],
  ])('is not known when %s', (_, inside) => {
    expect(read(inside)).toBeNull();
  });
});

describe('what is left after buying', () => {
  it('stands below the price, with what you have now', async () => {
    const { roblox, errors } = await open(amount('250'), 1234);
    await vi.waitFor(() => expect(lines()).toEqual(['Left after this: Robux 984']));
    expect($('.details').lastElementChild).toBe($('.rn-balance-after'));
    expect(roblox.calls.map((call) => call.url.href)).toEqual(['https://economy.roblox.com/v1/users/7/currency']);
    expect(errors).toEqual([]);
  });

  it('is nothing when the price is all that you have', async () => {
    await open(amount('1,000'), 1000);
    await vi.waitFor(() => expect(lines()).toEqual(['Left after this: Robux 0']));
  });

  it('asks again for each window, because you may have bought something since', async () => {
    let robux = 1000;
    const { roblox } = await open(amount('100'), () => ({ robux }));
    await vi.waitFor(() => expect(lines()).toEqual(['Left after this: Robux 900']));
    $('[role=dialog]').remove();
    robux = 900;
    page(dialog(amount('100')));
    await vi.waitFor(() => expect(lines()).toEqual(['Left after this: Robux 800']));
    expect(roblox.to(BALANCE)).toHaveLength(2);
  });

  it.each([
    ['you have too little', { robux: 249 }],
    ['the balance cannot be had', status(500)],
    ['you are not allowed to know it', status(403)],
    ['the answer makes no sense', { coins: 5 }],
  ])('says nothing when %s', async (_, answer) => {
    const { roblox, errors } = await open(amount('250'), answer);
    await vi.waitFor(() => expect(roblox.to(BALANCE).length).toBeGreaterThan(0));
    await pause(10);
    expect(lines()).toEqual([]);
    expect(errors).toEqual([]);
  });

  it.each([
    ['is free', amount('0')],
    ['has no exact price', amount('1.2K')],
    ['shows no price', ''],
  ])('asks nothing when the thing %s', async (_, inside) => {
    const { roblox, errors } = await open(inside);
    await pause(10);
    expect(roblox.calls).toEqual([]);
    expect(lines()).toEqual([]);
    expect(errors).toEqual([]);
  });

  it.each([
    ['without the picture', '<div role="dialog"><div id="rbx-unified-purchase-heading">Buy</div></div>'],
    [
      'with nothing after the picture',
      '<div role="dialog"><div id="rbx-unified-purchase-heading">Buy</div><div class="unified-modal-thumbnail-container"></div></div>',
    ],
    ['that is in no window', '<div id="rbx-unified-purchase-heading">Buy</div>'],
  ])('leaves a heading %s alone', async (_, html) => {
    signIn(7);
    const { roblox, errors } = await run('balanceAfter', HOME, { [BALANCE]: { robux: 9 } });
    page(html);
    await pause(10);
    expect(roblox.calls).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('asks nothing when nobody is signed in', async () => {
    const { roblox } = await run('balanceAfter', HOME, { [BALANCE]: { robux: 9000 } });
    page(dialog(amount('5')));
    await pause(10);
    expect(roblox.calls).toEqual([]);
    expect(lines()).toEqual([]);
  });

  it('writes nothing when it is turned off while the answer is on its way', async () => {
    let late: (value: unknown) => void = () => undefined;
    const { roblox, errors } = await open(amount('250'), () => new Promise((resolve) => (late = resolve)));
    await vi.waitFor(() => expect(roblox.to(BALANCE)).toHaveLength(1));
    await turnOff();
    late({ robux: 1000 });
    await pause(10);
    expect(lines()).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('takes its line away when turned off', async () => {
    await open();
    await vi.waitFor(() => expect(lines()).toHaveLength(1));
    await turnOff();
    expect(lines()).toEqual([]);
    expect($('.details').textContent).toContain('Fine Hat');
  });
});
