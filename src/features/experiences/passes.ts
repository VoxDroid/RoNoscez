import type { Pass } from '../../api/experiences.ts';
import { currentUser } from '../../api/users.ts';
import { fill, h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { whenVisible } from '../../core/visible.ts';
import { button, select } from '../../ui/controls.ts';
import { facts, loadInto, moreList, panel, pill, skeleton } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { picture } from '../../ui/picture.ts';
import { robux } from '../../ui/robux.ts';
import { experienceMeta } from './meta.ts';

type Sort = 'cheapest' | 'dearest' | 'newest';

export interface PassTotals {
  all: number;
  owned: number;
  left: number;
}

const cost = (passes: readonly Pass[]) => passes.reduce((sum, pass) => sum + (pass.price ?? 0), 0);

export function totals(passes: readonly Pass[]): PassTotals {
  const all = cost(passes);
  const owned = cost(passes.filter((pass) => pass.isOwned));
  return { all, owned, left: all - owned };
}

export function sortPasses(passes: readonly Pass[], sort: Sort): Pass[] {
  const price = (pass: Pass) => pass.price ?? 0;
  return [...passes].sort((a, b) =>
    sort === 'newest' ? b.created - a.created : sort === 'cheapest' ? price(a) - price(b) : price(b) - price(a),
  );
}

export const experiencePasses: Run<'experiencePasses'> = async (context) => {
  const { api, signal, place, first, each } = context;
  const { universeId } = await experienceMeta(context);
  const store = await first('#store.tab-pane');
  const { root, body, actions, detail } = panel(t('passes'), 'passes');

  const row = (pass: Pass) =>
    h(
      'article',
      { class: 'rn-row' },
      picture(api.thumbnails.get('GamePass', pass.id), 'round'),
      h(
        'div',
        { class: 'rn-row-text' },
        h('a', { href: `/game-pass/${pass.id}/pass`, title: pass.displayName }, pass.displayName),
      ),
      h('div', { class: 'rn-row-side' }, pass.isOwned ? pill(t('owned'), 'check') : robux(pass.price ?? 0)),
    );

  /** Roblox lists passes in its own order right below, so the sorted list stays out of the way. */
  const list = (passes: readonly Pass[]) => {
    const area = h('div');
    const draw = (sort: Sort) => fill(area, moreList(sortPasses(passes, sort), row, 20, 'rn-rows'));
    const sorts = (['cheapest', 'dearest', 'newest'] as const).map((value) => ({ value, label: t(`sort_${value}`) }));
    draw('cheapest');
    openDialog(t('passes'), [h('div', { class: 'rn-toolbar' }, select(t('sort'), sorts, 'cheapest', draw)), area], signal);
  };

  let remove = place(root, 'prepend', store);
  let none = false;
  // Right above Roblox's own passes, which can have Subscriptions before them. Until there are any, at the top.
  each('#rbx-game-passes', (theirs) => {
    if (none) return;
    remove();
    remove = place(root, 'before', theirs);
  });
  await whenVisible(root, signal);
  await loadInto({
    into: body,
    signal,
    // About as high as what comes, so that the store below does not jump.
    waiting: () => skeleton(1),
    load: async () => {
      const { data, complete } = await api.experiences.passes(universeId, signal);
      return { passes: data.filter((pass) => pass.isForSale || pass.isOwned), complete };
    },
    show: ({ passes, complete }) => {
      // Roblox says so itself, right below.
      if (passes.length === 0) {
        none = true;
        remove();
        return null;
      }
      detail.textContent = `${full(passes.length)}${complete ? '' : '+'}`;
      const sum = totals(passes);
      const mine = passes.filter((pass) => pass.isOwned).length;
      /** Without all of them, this is only the least that it can be. */
      const least = (amount: number) => (complete ? robux(amount) : h('span', {}, robux(amount), '+'));
      fill(actions, button({ label: t('seeAll'), size: 'small', onClick: () => list(passes) }));
      // Whoever owns passes sees them also when none is sold. "0 Robux" would say that they are free.
      const sold = passes.some((pass) => pass.isForSale);
      return facts(
        { label: t('allPassesCost'), value: sold ? least(sum.all) : t('notForSale') },
        // One that is no longer sold has no price, and "0 Robux" would look like none.
        currentUser()
          ? {
              label: t('passesOwned'),
              value: sum.owned === 0 && mine > 0 ? `${full(mine)}${complete ? '' : '+'}` : least(sum.owned),
            }
          : null,
        sold && currentUser() ? { label: t('passesLeft'), value: least(sum.left) } : null,
      );
    },
  });
};
