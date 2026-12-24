import type { Product } from '../../api/experiences.ts';
import { fill, h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { whenVisible } from '../../core/visible.ts';
import { button, searchBox, select } from '../../ui/controls.ts';
import { empty, facts, loadInto, moreList, panel } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { robux } from '../../ui/robux.ts';
import { experienceMeta } from './meta.ts';

type Sort = 'cheapest' | 'dearest' | 'name';

export function sortProducts(products: readonly Product[], sort: Sort): Product[] {
  return [...products].sort((a, b) =>
    sort === 'name' ? a.name.localeCompare(b.name) : sort === 'cheapest' ? a.price - b.price : b.price - a.price,
  );
}

/** What an experience sells while you play, which the page does not say. */
export const developerProducts: Run<'developerProducts'> = async (context) => {
  const { api, signal, place, first } = context;
  const { universeId } = await experienceMeta(context);
  const store = await first('#store.tab-pane');
  const { root, body, actions, detail } = panel(t('products'), 'products');

  const row = ({ name, price }: Product) =>
    h(
      'article',
      { class: 'rn-row' },
      h('div', { class: 'rn-row-text' }, h('strong', {}, name)),
      h('div', { class: 'rn-row-side' }, robux(price)),
    );

  const list = (products: readonly Product[]) => {
    const area = h('div');
    let sort: Sort = 'cheapest';
    let text = '';
    const draw = () => {
      const visible = sortProducts(products, sort).filter(({ name }) => name.toLowerCase().includes(text));
      fill(area, visible.length > 0 ? moreList(visible, row, 30, 'rn-rows') : empty(t('nothingMatches'), 'search'));
    };
    const sorts = (['cheapest', 'dearest', 'name'] as const).map((value) => ({ value, label: t(`sort_${value}`) }));
    const search = searchBox(t('searchProducts'), (value) => {
      text = value.toLowerCase();
      draw();
    });
    const order = select(t('sort'), sorts, sort, (value) => {
      sort = value;
      draw();
    });
    draw();
    openDialog(t('products'), [h('div', { class: 'rn-toolbar' }, search, order), area], signal);
  };

  place(root, 'append', store);
  await whenVisible(root, signal);
  await loadInto({
    into: body,
    signal,
    load: () => api.experiences.products(universeId, signal),
    show: ({ data, complete }) => {
      const [cheapest] = sortProducts(data, 'cheapest');
      const [dearest] = sortProducts(data, 'dearest');
      if (!cheapest || !dearest) return empty(t('noProducts'));
      detail.textContent = `${full(data.length)}${complete ? '' : '+'}`;
      fill(actions, button({ label: t('seeAll'), size: 'small', onClick: () => list(data) }));
      return [
        h('p', { class: 'rn-note' }, t('productsHint')),
        facts(
          { label: t('cheapest'), value: robux(cheapest.price), hint: cheapest.name },
          { label: t('dearest'), value: robux(dearest.price), hint: dearest.name },
        ),
      ];
    },
  });
};
