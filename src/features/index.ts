import type { Features } from '../core/runtime.ts';
import { settingsLink } from './appearance/link.ts';
import { declutter, streamerMode } from './appearance/marks.ts';
import { theme } from './appearance/theme.ts';
import { communityFacts } from './communities/facts.ts';
import { experienceBadges } from './experiences/badges.ts';
import { experienceFacts } from './experiences/facts.ts';
import { friendsPlayed } from './experiences/friends.ts';
import { experiencePasses } from './experiences/passes.ts';
import { experiencePlaces } from './experiences/places.ts';
import { cardActions } from './home/actions.ts';
import { hiddenExperiences } from './home/hidden.ts';
import { palette } from './home/palette.ts';
import { cardPeek } from './home/peek.ts';
import { pins } from './home/pins.ts';
import { homeRows } from './home/rows.ts';
import { exactRobux } from './marketplace/balance.ts';
import { itemFacts } from './marketplace/facts.ts';
import { itemHistory } from './marketplace/history.ts';
import { recentItems } from './marketplace/recent.ts';
import { spending } from './marketplace/spending.ts';
import { profileFacts } from './profiles/facts.ts';
import { mutualFriends } from './profiles/mutual.ts';
import { notes } from './profiles/notes.ts';
import { lastOnline } from './profiles/online.ts';
import { outfitValue } from './profiles/outfit.ts';
import { friendWatch } from './profiles/watch.ts';
import { serverBrowser } from './servers/browser.ts';
import { quickJoin } from './servers/quick.ts';

/** The code behind every entry in the catalogue. The type makes sure none is missing. */
export const features: Features = {
  cardActions,
  cardPeek,
  communityFacts,
  declutter,
  exactRobux,
  experienceBadges,
  experienceFacts,
  experiencePasses,
  experiencePlaces,
  friendsPlayed,
  friendWatch,
  hiddenExperiences,
  homeRows,
  itemFacts,
  itemHistory,
  lastOnline,
  mutualFriends,
  notes,
  outfitValue,
  palette,
  pins,
  profileFacts,
  quickJoin,
  recentItems,
  serverBrowser,
  settingsLink,
  spending,
  streamerMode,
  theme,
};
