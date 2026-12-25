import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { full } from '../../core/format.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { pill } from '../../ui/layout.ts';
import { at, shelf } from '../../ui/shelf.ts';

/** A number that Roblox shortened, such as "2.7M" or "12K+". */
const SHORT = /\d[\d.,]*\s?[KMB]\+?/;

/** Whether somebody follows you, and the exact numbers behind "2.7M Followers". */
export const connections: Run<'connections'> = async ({ api, page, signal, each, place, first }) => {
  const { id } = page as { id: number };
  const header = await first('.user-profile-header');
  const me = currentUser();
  const numbers = async () => {
    const counts = await api.users.counts(id, signal);
    each<HTMLAnchorElement>('.user-profile-header a', (link) => {
      const label = link.querySelector<HTMLElement>('span:not(.rn)');
      if (!label) return;
      const exact = h('span', { class: `rn rn-same ${label.className}` });
      let placed = false;
      // Roblox draws the button first, and adds the number and the link later. One of the two labels is on the screen.
      const write = () => {
        const count = counts[/#!\/(friends|followers|following)$/.exec(link.href)?.[1] as keyof typeof counts];
        const text = label.textContent;
        const short = count !== undefined && SHORT.test(text);
        if (short) exact.textContent = text.replace(SHORT, full(count));
        if (short && !placed) {
          placed = true;
          place(exact, 'after', label);
        }
        exact.classList.toggle('rn-replaced', !short);
        label.classList.toggle('rn-replaced', short);
      };
      write();
      const observer = new MutationObserver(write);
      observer.observe(label, { childList: true, characterData: true, subtree: true });
      observer.observe(link, { attributes: true, attributeFilter: ['href'] });
      signal.addEventListener('abort', () => {
        observer.disconnect();
        label.classList.remove('rn-replaced');
      });
    });
  };
  const follows = async () => {
    if (!me || me === id || !(await api.users.follows(id, signal))) return;
    shelf(place, header, at('followsYou', pill(t('followsYou'), 'check')));
  };
  await Promise.all([numbers(), follows()]);
};
