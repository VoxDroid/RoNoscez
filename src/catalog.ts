import type { PageKind } from './core/router.ts';

/**
 * Every feature, described once. The settings page is built from this list and
 * the content script uses it to decide what runs where, so a feature that is
 * not in here does not exist.
 */
export type Section = 'experiences' | 'servers' | 'home' | 'profiles' | 'marketplace' | 'communities' | 'appearance';

export type OptionSpec =
  | { type: 'toggle'; default: boolean }
  | { type: 'choice'; values: readonly string[]; default: string }
  | { type: 'color'; default: string }
  | { type: 'text'; default: string }
  /** The code of one, or 'auto' for the one that Roblox charges in. */
  | { type: 'currency'; default: string };

export interface FeatureSpec {
  section: Section;
  /** Where the feature runs. 'all' keeps it alive while the address changes. */
  pages: readonly PageKind[] | 'all';
  on: boolean;
  options: Readonly<Record<string, OptionSpec>>;
}

const catalog = {
  experienceFacts: { section: 'experiences', pages: ['experience'], on: true, options: {} },
  experienceBadges: { section: 'experiences', pages: ['experience'], on: true, options: {} },
  experiencePasses: { section: 'experiences', pages: ['experience'], on: true, options: {} },
  friendsPlayed: { section: 'experiences', pages: ['experience'], on: true, options: {} },
  developerProducts: { section: 'experiences', pages: ['experience'], on: true, options: {} },
  experiencePlaces: { section: 'experiences', pages: ['experience'], on: true, options: {} },
  liveNumbers: { section: 'experiences', pages: ['experience'], on: true, options: {} },
  experienceEvents: { section: 'experiences', pages: ['experience'], on: true, options: {} },
  badgeFacts: { section: 'experiences', pages: ['badge'], on: true, options: {} },
  badgePeek: { section: 'experiences', pages: 'all', on: true, options: {} },
  serverBrowser: {
    section: 'servers',
    pages: ['experience'],
    on: true,
    options: {
      sort: { type: 'choice', values: ['ping', 'fewest', 'most'], default: 'ping' },
      remember: { type: 'toggle', default: true },
    },
  },
  quickJoin: {
    section: 'servers',
    pages: ['experience'],
    on: true,
    options: {
      prefer: { type: 'choice', values: ['ping', 'fewest', 'most'], default: 'ping' },
      remember: { type: 'toggle', default: true },
    },
  },
  privateServers: { section: 'servers', pages: ['inventory'], on: true, options: {} },
  palette: { section: 'home', pages: 'all', on: true, options: {} },
  cardPeek: { section: 'home', pages: 'all', on: true, options: {} },
  cardActions: {
    section: 'home',
    pages: 'all',
    on: true,
    options: {
      play: { type: 'toggle', default: true },
      pin: { type: 'toggle', default: true },
      hide: { type: 'toggle', default: true },
    },
  },
  homeRows: { section: 'home', pages: ['home'], on: true, options: {} },
  pins: { section: 'home', pages: ['home', 'charts'], on: true, options: { folders: { type: 'toggle', default: true } } },
  // On the page of an experience it only notes that somebody was there.
  freshUpdates: { section: 'home', pages: ['home', 'experience'], on: true, options: {} },
  chartFinder: { section: 'home', pages: ['charts'], on: true, options: {} },
  friendsPlaying: { section: 'home', pages: ['home'], on: true, options: {} },
  weekPlayed: { section: 'home', pages: ['home', 'charts'], on: true, options: {} },
  hiddenExperiences: { section: 'home', pages: 'all', on: true, options: {} },
  profileFacts: { section: 'profiles', pages: ['profile'], on: true, options: {} },
  outfitValue: { section: 'profiles', pages: ['profile'], on: true, options: {} },
  lastOnline: { section: 'profiles', pages: 'all', on: true, options: { background: { type: 'toggle', default: false } } },
  liveFriends: { section: 'profiles', pages: ['home', 'friends'], on: true, options: {} },
  mutualFriends: { section: 'profiles', pages: ['profile'], on: true, options: {} },
  sharedCommunities: { section: 'profiles', pages: ['profile'], on: true, options: {} },
  favoriteFriends: { section: 'profiles', pages: ['home', 'profile', 'friends'], on: true, options: {} },
  personPeek: { section: 'profiles', pages: 'all', on: true, options: {} },
  connections: { section: 'profiles', pages: ['profile'], on: true, options: {} },
  savedOutfits: { section: 'profiles', pages: ['profile'], on: true, options: {} },
  friendList: { section: 'profiles', pages: ['friends'], on: true, options: {} },
  friendRequests: { section: 'profiles', pages: ['friends'], on: true, options: {} },
  messageSearch: { section: 'profiles', pages: ['messages'], on: true, options: {} },
  peopleFound: { section: 'profiles', pages: ['people'], on: true, options: {} },
  notes: { section: 'profiles', pages: ['profile', 'experience', 'community'], on: true, options: {} },
  friendWatch: { section: 'profiles', pages: ['friends', 'home'], on: false, options: {} },
  itemFacts: { section: 'marketplace', pages: ['item'], on: true, options: {} },
  itemPeek: { section: 'marketplace', pages: 'all', on: true, options: {} },
  itemHistory: { section: 'marketplace', pages: ['item'], on: true, options: {} },
  friendsOwn: { section: 'marketplace', pages: ['item'], on: true, options: {} },
  itemOwners: { section: 'marketplace', pages: ['item'], on: true, options: {} },
  priceWatch: { section: 'marketplace', pages: ['item', 'marketplace', 'home'], on: true, options: {} },
  recentItems: { section: 'marketplace', pages: ['item', 'marketplace'], on: true, options: {} },
  inventorySearch: { section: 'marketplace', pages: ['inventory'], on: true, options: {} },
  avatarSearch: { section: 'marketplace', pages: ['avatar'], on: true, options: {} },
  itemBundles: { section: 'marketplace', pages: ['item'], on: true, options: {} },
  tradeSearch: { section: 'marketplace', pages: ['trades'], on: true, options: {} },
  tradeList: { section: 'marketplace', pages: ['trades'], on: true, options: {} },
  wearMore: { section: 'marketplace', pages: ['avatar'], on: true, options: {} },
  tradeBalance: { section: 'marketplace', pages: ['trades'], on: true, options: {} },
  spending: { section: 'marketplace', pages: ['transactions'], on: true, options: {} },
  // After spending, so that its button ends up above it.
  transactions: { section: 'marketplace', pages: ['transactions'], on: true, options: {} },
  balanceAfter: { section: 'marketplace', pages: 'all', on: true, options: {} },
  realMoney: {
    section: 'marketplace',
    pages: 'all',
    on: false,
    options: { currency: { type: 'currency', default: 'auto' }, rate: { type: 'text', default: '' } },
  },
  robuxPacks: { section: 'marketplace', pages: 'all', on: true, options: {} },
  exactRobux: { section: 'marketplace', pages: 'all', on: true, options: {} },
  communityFacts: { section: 'communities', pages: ['community'], on: true, options: {} },
  communityPeek: { section: 'communities', pages: 'all', on: true, options: {} },
  communityList: {
    section: 'communities',
    pages: ['community', 'communities'],
    on: true,
    options: { folders: { type: 'toggle', default: true } },
  },
  pendingCommunities: { section: 'communities', pages: ['community', 'communities'], on: true, options: {} },
  communityMember: { section: 'communities', pages: ['community'], on: true, options: {} },
  communityRanks: { section: 'communities', pages: ['community'], on: true, options: {} },
  communityFriends: { section: 'communities', pages: ['community'], on: true, options: {} },
  sideBar: { section: 'appearance', pages: 'all', on: true, options: { peek: { type: 'toggle', default: true } } },
  menuEntries: { section: 'appearance', pages: 'all', on: true, options: {} },
  headStart: {
    section: 'appearance',
    pages: 'all',
    on: true,
    options: { fetch: { type: 'toggle', default: true }, shapes: { type: 'toggle', default: true } },
  },
  motion: {
    section: 'appearance',
    pages: 'all',
    on: true,
    options: {
      pages: { type: 'toggle', default: true },
      popups: { type: 'toggle', default: true },
      chat: { type: 'toggle', default: true },
      cards: { type: 'toggle', default: true },
    },
  },
  theme: {
    section: 'appearance',
    pages: 'all',
    on: false,
    options: {
      accent: { type: 'color', default: '#335fff' },
      black: { type: 'toggle', default: false },
    },
  },
  tidyPages: { section: 'appearance', pages: 'all', on: true, options: {} },
  hideAds: { section: 'appearance', pages: 'all', on: false, options: {} },
  declutter: {
    section: 'appearance',
    pages: 'all',
    on: false,
    options: {
      download: { type: 'toggle', default: true },
      robux: { type: 'toggle', default: true },
      counts: { type: 'toggle', default: false },
    },
  },
  streamerMode: {
    section: 'appearance',
    pages: 'all',
    on: false,
    options: {
      balance: { type: 'toggle', default: true },
      names: { type: 'toggle', default: true },
      alerts: { type: 'toggle', default: true },
    },
  },
  noticeFilter: { section: 'appearance', pages: 'all', on: true, options: {} },
  settingsLink: { section: 'appearance', pages: 'all', on: true, options: {} },
} as const satisfies Record<string, FeatureSpec>;

export type FeatureId = keyof typeof catalog;

type ValueOf<S> = S extends { type: 'toggle' }
  ? boolean
  : S extends { type: 'choice'; values: readonly (infer V)[] }
    ? V
    : string;

export type OptionsOf<I extends FeatureId> = {
  readonly [K in keyof (typeof catalog)[I]['options']]: ValueOf<(typeof catalog)[I]['options'][K]>;
};

export const CATALOG: Readonly<Record<FeatureId, FeatureSpec>> = catalog;
export const FEATURE_IDS = Object.keys(catalog) as FeatureId[];
export const SECTIONS: readonly Section[] = [
  'experiences',
  'servers',
  'home',
  'profiles',
  'marketplace',
  'communities',
  'appearance',
];
