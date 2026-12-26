import type { FeatureId } from '../../catalog.ts';
import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Context, Run } from '../../core/runtime.ts';
import { Settings } from '../../core/settings.ts';
import { openSettings } from '../../core/settings-page.ts';
import { icon } from '../../ui/icons.ts';

/**
 * Adds an entry to the menu behind Roblox's gear. Roblox has two of these menus: a list of its own and a newer one.
 * `made` can dress up each entry before it is there. `first` puts it before the other ones of RoNoscez.
 */
export function gearEntry(
  { each, place }: Pick<Context<FeatureId>, 'each' | 'place'>,
  label: string,
  onClick: () => void,
  made?: (entry: HTMLButtonElement) => void,
  first = false,
): void {
  let done: () => void = () => undefined;
  const add = (entry: Element, menu: Element) => {
    // Roblox may build the menu again each time it opens. Let go of the old one.
    done();
    done = place(entry, 'end', menu);
    // Whichever starts last would stand last, also after it was switched off and on.
    if (first) menu.querySelector(':scope > :is(.rn-menu-item, .rn-nav-entry)')?.before(entry);
  };
  const link = (props: Record<string, string>) => {
    const entry = h('button', { type: 'button', onClick, ...props }, label);
    made?.(entry);
    return entry;
  };

  each('#settings-popover-menu', (menu) =>
    add(h('li', { class: 'rn-menu-item' }, link({ class: 'rbx-menu-item rn-menu-entry' })), menu),
  );
  each('.nav-foundation-menu', (menu) => {
    // Robux and other things in the header have a menu of the same kind.
    if (menu.querySelector('a[href*="/my/account"]')) add(link({ class: 'rn rn-nav-entry', role: 'menuitem' }), menu);
  });
}

/**
 * A switch for streamer mode within reach, for whoever has used it. The way to the one in the settings leads past what
 * it is there to cover.
 */
async function streamerSwitch(context: Context<'settingsLink'>): Promise<void> {
  const { vault, isOn, signal } = context;
  let on = isOn('streamerMode');
  let added = false;
  let entry: HTMLElement | undefined;
  const draw = () =>
    entry?.setAttribute(entry.getAttribute('role') === 'menuitemcheckbox' ? 'aria-checked' : 'aria-pressed', String(on));
  // One after the other, so that two quick presses end where they began.
  let last: Promise<unknown> = Promise.resolve();
  const flip = () => {
    last = last
      .then(async () => {
        const settings = await new Settings(vault.settings).load();
        await settings.set('streamerMode', 'on', !settings.on('streamerMode'));
      })
      // What could not be saved says so by itself, and the next press still counts.
      .catch(() => undefined);
  };
  const add = () => {
    if (added) return;
    added = true;
    gearEntry(
      context,
      t('f_streamerMode'),
      flip,
      (made) => {
        if (made.hasAttribute('role')) made.setAttribute('role', 'menuitemcheckbox');
        made.append(icon('check', 16));
        entry = made;
        draw();
      },
    );
  };
  vault.settings.onChange((saved) => {
    on = saved['streamerMode']?.['on'] === true;
    if (on) add();
    draw();
  }, signal);
  const used = on || (await vault.streamed.get()) || 'streamerMode' in (await vault.settings.get());
  if (used && !signal.aborted) add();
}

export const settingsLink: Run<'settingsLink'> = (context) => {
  gearEntry(context, t('page_ronoscez'), openSettings);
  return streamerSwitch(context);
};
