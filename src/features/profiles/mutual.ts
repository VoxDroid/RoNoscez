import { currentUser } from '../../api/users.ts';
import { ago, day, moment } from '../../core/format.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { pill } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { people } from '../../ui/people.ts';
import { at, shelf } from '../../ui/shelf.ts';

/** The friends you share with somebody, and since when you are friends. */
export const mutualFriends: Run<'mutualFriends'> = async ({ api, page, signal, place, first }) => {
  const { id } = page as { id: number };
  const header = await first('.user-profile-header');
  const me = currentUser();
  if (!me || me === id) return;
  const insight = await api.users.insight(id);
  if (!insight || signal.aborted) return;
  const { friendsSince, mutual } = insight;
  const show = () => openDialog(t('mutualFriends'), people(api, mutual), signal);
  if (friendsSince === null && mutual.length === 0) return;
  shelf(
    place,
    header,
    friendsSince !== null &&
      at('friendsSince', pill(t('friendsSince', day(friendsSince)), 'users', `${moment(friendsSince)} (${ago(friendsSince)})`)),
    mutual.length > 0 &&
      at('mutual', button({ label: plural('mutualCount', mutual.length), icon: 'users', size: 'small', onClick: show })),
  );
};
