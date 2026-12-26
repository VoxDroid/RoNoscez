import { currentUser } from '../../api/users.ts';
import { h } from '../../core/dom.ts';
import { ApiError } from '../../core/http.ts';
import { plural, t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';
import { loadInto } from '../../ui/layout.ts';
import { openDialog } from '../../ui/overlays.ts';
import { people } from '../../ui/people.ts';
import { shelf } from '../../ui/shelf.ts';
import { experienceMeta } from './meta.ts';

/** Which of your friends have played this. Roblox no longer says when. */
export const friendsPlayed: Run<'friendsPlayed'> = async (context) => {
  const { api, signal, place, first } = context;
  const anchor = await first('.game-calls-to-action');
  const me = currentUser();
  if (!me) return;
  const { universeId } = await experienceMeta(context);
  const friends = await api.users.whoPlayed(me, universeId, signal).catch((error) => {
    // Nice to know, and not worth a complaint when Roblox is busy.
    if (error instanceof ApiError) return [];
    throw error;
  });
  if (friends.length === 0) return;

  const show = () => {
    const list = h('div');
    openDialog(t('friendsPlayed'), list, signal);
    void loadInto({
      into: list,
      signal,
      load: () => api.users.people(friends, signal),
      show: (list) => people(api, list),
    });
  };
  const label = plural('friendsPlayedCount', friends.length);
  const count = button({ label, icon: 'users', size: 'small', onClick: show });
  // Where Roblox makes this column narrow, the text is cut off.
  count.title = label;
  shelf(place, anchor, count);
};
