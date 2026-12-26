import type { Features } from '../core/runtime.ts';
import { hideAds } from './appearance/ads.ts';
import { headStart } from './appearance/ahead.ts';
import { settingsLink } from './appearance/link.ts';
import { declutter, motion, streamerMode } from './appearance/marks.ts';
import { menuEntries } from './appearance/menu.ts';
import { noticeFilter } from './appearance/notices.ts';
import { sideBar } from './appearance/sidebar.ts';
import { theme } from './appearance/theme.ts';
import { tidyPages } from './appearance/tidy.ts';
import { communityFacts } from './communities/facts.ts';
import { communityFriends } from './communities/friends.ts';
import { communityList } from './communities/list.ts';
import { communityMember } from './communities/member.ts';
import { communityPeek } from './communities/peek.ts';
import { pendingCommunities } from './communities/pending.ts';
import { communityRanks } from './communities/ranks.ts';
import { badgeFacts } from './experiences/badge.ts';
import { badgePeek } from './experiences/badgePeek.ts';
import { experienceBadges } from './experiences/badges.ts';
import { experienceEvents } from './experiences/events.ts';
import { experienceFacts } from './experiences/facts.ts';
import { friendsPlayed } from './experiences/friends.ts';
import { liveNumbers } from './experiences/live.ts';
import { experiencePasses } from './experiences/passes.ts';
import { experiencePlaces } from './experiences/places.ts';
import { developerProducts } from './experiences/products.ts';
import { cardActions } from './home/actions.ts';
import { chartFinder } from './home/charts.ts';
import { hiddenExperiences } from './home/hidden.ts';
import { palette } from './home/palette.ts';
import { cardPeek } from './home/peek.ts';
import { pins } from './home/pins.ts';
import { friendsPlaying } from './home/playing.ts';
import { homeRows } from './home/rows.ts';
import { freshUpdates } from './home/updates.ts';
import { weekPlayed } from './home/week.ts';
import { balanceAfter } from './marketplace/after.ts';
import { avatarSearch } from './marketplace/avatar.ts';
import { exactRobux } from './marketplace/balance.ts';
import { itemBundles } from './marketplace/bundles.ts';
import { itemOwners } from './marketplace/copies.ts';
import { itemFacts } from './marketplace/facts.ts';
import { itemHistory } from './marketplace/history.ts';
import { inventorySearch } from './marketplace/inventory.ts';
import { friendsOwn } from './marketplace/owners.ts';
import { robuxPacks } from './marketplace/packs.ts';
import { itemPeek } from './marketplace/peek.ts';
import { recentItems } from './marketplace/recent.ts';
import { spending } from './marketplace/spending.ts';
import { tradeList } from './marketplace/tradeList.ts';
import { tradeSearch } from './marketplace/tradeSearch.ts';
import { tradeBalance } from './marketplace/trades.ts';
import { transactions } from './marketplace/transactions.ts';
import { priceWatch } from './marketplace/watch.ts';
import { wearMore } from './marketplace/wear.ts';
import { realMoney } from './marketplace/worth.ts';
import { sharedCommunities } from './profiles/communities.ts';
import { connections } from './profiles/connections.ts';
import { profileFacts } from './profiles/facts.ts';
import { favoriteFriends } from './profiles/favorites.ts';
import { peopleFound } from './profiles/found.ts';
import { friendList } from './profiles/friends.ts';
import { liveFriends } from './profiles/live.ts';
import { messageSearch } from './profiles/messages.ts';
import { mutualFriends } from './profiles/mutual.ts';
import { notes } from './profiles/notes.ts';
import { lastOnline } from './profiles/online.ts';
import { outfitValue } from './profiles/outfit.ts';
import { savedOutfits } from './profiles/outfits.ts';
import { personPeek } from './profiles/peek.ts';
import { friendRequests } from './profiles/requests.ts';
import { friendWatch } from './profiles/watch.ts';
import { serverBrowser } from './servers/browser.ts';
import { privateServers } from './servers/private.ts';
import { quickJoin } from './servers/quick.ts';

/** The code behind every entry in the catalogue. The type makes sure none is missing. */
export const features: Features = {
  headStart,
  motion,
  wearMore,
  friendsPlaying,
  itemOwners,
  tradeList,
  itemBundles,
  tradeSearch,
  transactions,
  connections,
  friendList,
  savedOutfits,
  personPeek,
  menuEntries,
  communityMember,
  pendingCommunities,
  communityFriends,
  communityRanks,
  communityList,
  sideBar,
  tidyPages,
  tradeBalance,
  avatarSearch,
  inventorySearch,
  friendsOwn,
  friendRequests,
  peopleFound,
  sharedCommunities,
  developerProducts,
  badgeFacts,
  badgePeek,
  communityPeek,
  cardActions,
  cardPeek,
  communityFacts,
  declutter,
  hideAds,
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
  itemPeek,
  chartFinder,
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
  liveNumbers,
  experienceEvents,
  freshUpdates,
  favoriteFriends,
  liveFriends,
  weekPlayed,
  robuxPacks,
  priceWatch,
  balanceAfter,
  realMoney,
  privateServers,
  noticeFilter,
  messageSearch,
};
