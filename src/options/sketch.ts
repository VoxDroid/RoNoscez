import type { FeatureId, Section } from '../catalog.ts';
import { h, svg } from '../core/dom.ts';

/** What a part looks like. The number says how many of it, and the second one in how many columns. */
type Art =
  | ['button']
  | ['field']
  | ['chart']
  | ['lines' | 'facts' | 'tiles' | 'faces' | 'menu' | 'keys', number]
  | ['rows', number, number?];

type Box = readonly [x: number, y: number, width: number, height: number];

interface Drawing {
  /** The pages of Roblox. Each one gets a bar with a logo at its top. */
  sheets: readonly Box[];
  /** What Roblox shows itself. A box that is as wide as it is high becomes round. */
  roblox: readonly Box[];
  /** Where each feature is. */
  parts: Readonly<Partial<Record<FeatureId, readonly [Box, Art]>>>;
}

export const WIDTH = 560;
export const HEIGHT = 600;
const BAR = 24;

/** The pages of Roblox in the fewest lines, and the place of every feature on them. */
export const DRAWINGS: Readonly<Record<Section, Drawing>> = {
  experiences: {
    sheets: [
      [0, 0, 560, 492],
      [0, 506, 560, 94],
    ],
    roblox: [
      [16, 40, 316, 148],
      [348, 40, 150, 12],
      [348, 60, 92, 8],
      [16, 546, 40, 40],
    ],
    parts: {
      friendsPlayed: [
        [348, 84, 196, 50],
        ['faces', 4],
      ],
      liveNumbers: [[348, 142, 92, 40], ['button']],
      experienceEvents: [
        [452, 142, 92, 40],
        ['lines', 2],
      ],
      experienceFacts: [
        [16, 204, 528, 48],
        ['facts', 6],
      ],
      experienceBadges: [
        [16, 264, 316, 122],
        ['rows', 3],
      ],
      experiencePasses: [
        [344, 264, 200, 122],
        ['tiles', 2],
      ],
      experiencePlaces: [
        [16, 398, 256, 78],
        ['rows', 2],
      ],
      developerProducts: [
        [284, 398, 260, 78],
        ['tiles', 4],
      ],
      badgeFacts: [
        [72, 542, 300, 46],
        ['facts', 3],
      ],
      badgePeek: [
        [384, 542, 160, 46],
        ['lines', 3],
      ],
    },
  },
  servers: {
    sheets: [
      [0, 0, 560, 492],
      [0, 506, 560, 94],
    ],
    roblox: [
      [16, 40, 316, 164],
      [348, 40, 150, 12],
      [348, 60, 92, 8],
      [348, 156, 134, 48],
      [16, 220, 170, 10],
      [200, 220, 170, 10],
      [384, 220, 160, 10],
    ],
    parts: {
      quickJoin: [[492, 156, 52, 48], ['button']],
      serverBrowser: [
        [16, 246, 528, 232],
        ['rows', 4, 2],
      ],
      privateServers: [
        [16, 544, 528, 46],
        ['facts', 4],
      ],
    },
  },
  home: {
    sheets: [[0, 0, 560, 600]],
    roblox: [
      [16, 40, 30, 30],
      [16, 84, 74, 8],
      [16, 106, 60, 8],
      [16, 128, 68, 8],
      [16, 150, 54, 8],
      [112, 164, 116, 12],
      [112, 424, 96, 92],
      [112, 528, 70, 8],
      [220, 424, 96, 92],
      [220, 528, 60, 8],
    ],
    parts: {
      palette: [[112, 40, 300, 104], ['field']],
      homeRows: [[430, 158, 114, 26], ['button']],
      pins: [
        [112, 196, 432, 76],
        ['tiles', 6],
      ],
      friendsPlaying: [
        [112, 284, 210, 76],
        ['tiles', 3],
      ],
      freshUpdates: [
        [334, 284, 210, 76],
        ['tiles', 3],
      ],
      chartFinder: [
        [112, 372, 432, 40],
        ['keys', 7],
      ],
      cardActions: [
        [112, 548, 96, 36],
        ['keys', 3],
      ],
      weekPlayed: [[218, 548, 96, 36], ['button']],
      cardPeek: [
        [328, 424, 104, 160],
        ['lines', 5],
      ],
      hiddenExperiences: [
        [444, 424, 100, 160],
        ['tiles', 1],
      ],
    },
  },
  profiles: {
    sheets: [
      [0, 0, 346, 600],
      [360, 0, 200, 600],
    ],
    roblox: [
      [16, 40, 60, 60],
      [90, 44, 120, 12],
      [90, 64, 74, 8],
      [16, 236, 118, 150],
      [376, 40, 80, 10],
      [376, 384, 32, 32],
      [418, 394, 96, 8],
      [376, 430, 32, 32],
      [418, 440, 80, 8],
      [376, 476, 32, 32],
      [418, 486, 104, 8],
      [376, 522, 32, 32],
      [418, 532, 70, 8],
    ],
    parts: {
      lastOnline: [[90, 80, 112, 26], ['button']],
      connections: [[214, 80, 116, 26], ['button']],
      mutualFriends: [
        [16, 118, 152, 42],
        ['faces', 4],
      ],
      sharedCommunities: [
        [178, 118, 152, 42],
        ['faces', 3],
      ],
      peopleFound: [[16, 394, 118, 26], ['field']],
      profileFacts: [
        [16, 172, 314, 50],
        ['facts', 3],
      ],
      outfitValue: [
        [146, 236, 184, 92],
        ['rows', 2],
      ],
      savedOutfits: [
        [146, 340, 184, 74],
        ['tiles', 3],
      ],
      notes: [
        [16, 428, 314, 66],
        ['lines', 3],
      ],
      personPeek: [
        [16, 508, 96, 76],
        ['rows', 1],
      ],
      liveFriends: [
        [124, 508, 92, 76],
        ['faces', 2],
      ],
      friendList: [[376, 62, 168, 32], ['field']],
      favoriteFriends: [
        [228, 508, 102, 76],
        ['faces', 3],
      ],
      friendRequests: [
        [376, 106, 168, 170],
        ['rows', 4],
      ],
      friendWatch: [
        [376, 288, 168, 80],
        ['lines', 4],
      ],
      messageSearch: [[376, 562, 168, 28], ['field']],
    },
  },
  marketplace: {
    sheets: [
      [0, 0, 326, 322],
      [340, 0, 220, 194],
      [340, 208, 220, 114],
      [0, 336, 272, 264],
      [286, 336, 274, 264],
    ],
    roblox: [
      [16, 40, 104, 100],
      [132, 40, 90, 12],
      [356, 40, 76, 98],
      [356, 280, 36, 30],
      [402, 280, 36, 30],
      [448, 280, 36, 30],
      [494, 280, 36, 30],
      [16, 416, 90, 32],
      [16, 456, 90, 32],
      [16, 496, 90, 32],
      [16, 536, 90, 32],
      [118, 480, 138, 104],
    ],
    parts: {
      itemFacts: [
        [132, 62, 178, 42],
        ['facts', 3],
      ],
      itemPeek: [
        [444, 78, 98, 96],
        ['lines', 5],
      ],
      friendsOwn: [[132, 114, 84, 26], ['button']],
      itemBundles: [
        [226, 114, 84, 26],
        ['keys', 3],
      ],
      itemHistory: [[16, 150, 294, 68], ['chart']],
      itemOwners: [
        [16, 228, 142, 80],
        ['rows', 2],
      ],
      recentItems: [
        [168, 228, 142, 80],
        ['tiles', 3],
      ],
      wearMore: [
        [356, 148, 76, 32],
        ['keys', 5],
      ],
      avatarSearch: [[444, 40, 98, 28], ['field']],
      inventorySearch: [[356, 242, 188, 28], ['field']],
      tradeSearch: [[16, 376, 126, 30], ['field']],
      tradeList: [[152, 376, 104, 30], ['button']],
      tradeBalance: [
        [118, 418, 138, 50],
        ['facts', 2],
      ],
      priceWatch: [[232, 40, 78, 16], ['button']],
      exactRobux: [[454, 368, 90, 24], ['button']],
      robuxPacks: [[356, 184, 188, 10], ['button']],
      balanceAfter: [[302, 368, 66, 24], ['button']],
      realMoney: [[378, 368, 66, 24], ['button']],
      transactions: [
        [302, 398, 242, 130],
        ['rows', 3],
      ],
      spending: [
        [302, 540, 242, 46],
        ['facts', 3],
      ],
    },
  },
  communities: {
    sheets: [[0, 0, 560, 600]],
    roblox: [
      [196, 40, 348, 98],
      [196, 154, 150, 12],
      [196, 176, 220, 8],
      [196, 424, 168, 160],
    ],
    parts: {
      communityList: [
        [16, 40, 166, 380],
        ['rows', 8],
      ],
      pendingCommunities: [
        [16, 434, 166, 150],
        ['rows', 3],
      ],
      communityFacts: [
        [196, 200, 348, 52],
        ['facts', 4],
      ],
      communityRanks: [
        [196, 264, 168, 146],
        ['menu', 5],
      ],
      communityFriends: [
        [376, 264, 168, 62],
        ['faces', 4],
      ],
      communityMember: [[376, 338, 168, 72], ['field']],
      communityPeek: [
        [376, 424, 168, 160],
        ['lines', 6],
      ],
    },
  },
  appearance: {
    sheets: [[0, 0, 560, 600]],
    roblox: [
      [166, 126, 130, 12],
      [166, 328, 120, 12],
    ],
    parts: {
      sideBar: [[16, 40, 134, 28], ['button']],
      menuEntries: [
        [16, 80, 134, 388],
        ['menu', 9],
      ],
      streamerMode: [
        [166, 40, 232, 70],
        ['rows', 1],
      ],
      settingsLink: [
        [412, 40, 132, 70],
        ['menu', 2],
      ],
      noticeFilter: [
        [412, 118, 132, 28],
        ['keys', 4],
      ],
      motion: [
        [166, 152, 378, 160],
        ['tiles', 3],
      ],
      headStart: [
        [166, 352, 183, 116],
        ['tiles', 2],
      ],
      tidyPages: [
        [361, 352, 183, 54],
        ['lines', 2],
      ],
      hideAds: [
        [361, 414, 183, 54],
        ['tiles', 3],
      ],
      theme: [
        [16, 484, 256, 100],
        ['faces', 5],
      ],
      declutter: [
        [286, 484, 258, 100],
        ['lines', 5],
      ],
    },
  },
};

const bar = (x: number, y: number, width: number, height = 6, tone = '') =>
  svg('rect', { x, y, width, height, rx: height / 2, class: tone });
const dot = (x: number, y: number, r: number, tone = '') => svg('circle', { cx: x, cy: y, r, class: tone });

/** Lines of text do not end at the same place. */
const uneven = (index: number) => 0.9 - ((index * 3) % 4) * 0.13;

/** The marks inside of a part. "soft" is for what matters less. */
function marks([x, y, width, height]: Box, [kind, count = 1, columns = 1]: Art): SVGElement[] {
  const middle = y + height / 2;
  const each = Array.from({ length: count }, (_, index) => index);
  if (kind === 'button') return [dot(x + 16, middle, 4), bar(x + 26, middle - 3, width - 40)];
  if (kind === 'field') {
    const results = Array.from({ length: Math.floor((height - 34) / 20) + 1 }, (_, index) => index).slice(1);
    const top = results.length > 0 ? y + 17 : middle;
    return [
      svg('circle', { cx: x + 16, cy: top - 1, r: 4.5, class: 'line' }),
      svg('path', { d: `M${x + 19.5} ${top + 2.5}l4 4`, class: 'line' }),
      bar(x + 32, top - 3, width * 0.4),
      ...results.map((index) => bar(x + 12, top + index * 20, width * (0.8 - index * 0.12), 6, 'soft')),
    ];
  }
  if (kind === 'chart') {
    const heights = [0.35, 0.5, 0.3, 0.55, 0.45, 0.7, 0.62, 0.9, 0.74, 0.8];
    const step = (width - 28) / (heights.length - 1);
    const points = heights.map((part, index) => `${x + 14 + index * step} ${y + height - 12 - part * (height - 24)}`);
    return [svg('path', { d: `M${points.join('L')}`, class: 'line' })];
  }
  if (kind === 'lines') {
    const step = (height - 16) / count;
    return each.map((index) =>
      bar(x + 12, y + 8 + step * (index + 0.5) - 3, (width - 24) * uneven(index), 6, index ? 'soft' : ''),
    );
  }
  if (kind === 'facts') {
    const step = (width - 12) / count;
    return each.flatMap((index) => [
      bar(x + 12 + index * step, middle - 11, step * 0.38, 5, 'soft'),
      bar(x + 12 + index * step, middle + 2, step * 0.66, 8),
    ]);
  }
  if (kind === 'tiles') {
    const step = (width - 12) / count;
    const size = Math.min(step - 12, height - 36);
    return each.flatMap((index) => {
      const left = x + 12 + index * step;
      return [
        svg('rect', { x: left, y: y + 12, width: step - 12, height: size, rx: 6 }),
        bar(left, y + size + 18, (step - 12) * 0.7, 5, 'soft'),
      ];
    });
  }
  if (kind === 'faces') {
    const r = Math.min(13, height / 2 - 9);
    return each.map((index) => dot(x + 14 + r + index * r * 1.55, middle, r, index % 2 ? 'soft' : ''));
  }
  if (kind === 'keys') {
    const step = width / count;
    return each.map((index) => dot(x + step * (index + 0.5), middle, 6, index ? 'soft' : ''));
  }
  if (kind === 'menu') {
    const step = (height - 12) / count;
    return each.flatMap((index) => [
      dot(x + 18, y + 6 + step * (index + 0.5), 5),
      bar(x + 32, y + 3 + step * (index + 0.5), (width - 46) * uneven(index), 6, 'soft'),
    ]);
  }
  const wide = (width - 12) / columns;
  const step = (height - 12) / count;
  const r = Math.min(12, step / 2 - 5);
  return each.flatMap((index) =>
    Array.from({ length: columns }, (_, column) => {
      const left = x + 12 + column * wide;
      const center = y + 6 + step * (index + 0.5);
      return [
        dot(left + r, center, r),
        bar(left + 2 * r + 10, center - 8, (wide - 2 * r) * 0.4),
        bar(left + 2 * r + 10, center + 3, (wide - 2 * r) * 0.58, 5, 'soft'),
      ];
    }).flat(),
  );
}

/** Two opposite corners are round, as on everything that belongs to RoNoscez. */
function leaf([x, y, width, height]: Box): string {
  const r = Math.min(16, height / 2);
  const right = x + width;
  const bottom = y + height;
  return `M${x} ${y + r}a${r} ${r} 0 0 1 ${r} ${-r}H${right}V${bottom - r}a${r} ${r} 0 0 1 ${-r} ${r}H${x}Z`;
}

export interface Sketch {
  root: HTMLElement;
  /** Draws the pages that a section is about. */
  show(section: Section): void;
  /** Points out one feature, or none. */
  point(id: FeatureId | null): void;
  /** Lights a part up, or lets it go out. */
  light(id: FeatureId, on: boolean): void;
}

interface Hands {
  on: (id: FeatureId) => boolean;
  /** The pointer is on a part, or on none. */
  over: (id: FeatureId | null) => void;
  press: (id: FeatureId) => void;
}

/**
 * A picture of Roblox in which every feature is where it is on the site. It says
 * nothing that the list next to it does not say, so screen readers skip it, and
 * a press on a part is only a shorter way to the switch in the list.
 */
export function sketch({ on, over, press }: Hands): Sketch {
  const root = h('div', { class: 'sketch', 'aria-hidden': 'true' });
  const parts = new Map<FeatureId, SVGElement>();
  let shown: Section | undefined;

  const show = (section: Section) => {
    if (shown === section) return;
    shown = section;
    parts.clear();
    const { sheets, roblox, parts: places } = DRAWINGS[section];
    for (const [id, [box, art]] of Object.entries(places) as [FeatureId, readonly [Box, Art]][]) {
      const part = svg(
        'g',
        {
          class: 'part',
          'data-feature': id,
          'data-on': String(on(id)),
          onPointerenter: () => over(id),
          onPointerleave: () => over(null),
          onClick: () => press(id),
        },
        svg('path', { d: leaf(box), class: 'room' }),
        svg('g', { class: 'marks' }, marks(box, art)),
      );
      parts.set(id, part);
    }
    root.replaceChildren(
      svg('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, preserveAspectRatio: 'xMinYMin' }, [
        ...sheets.flatMap(([x, y, width, height]) => [
          svg('rect', { x, y, width, height, rx: 12, class: 'sheet' }),
          svg('rect', { x: x + 12, y: y + 9, width: 10, height: 10, rx: 2, class: 'roblox' }),
          svg('rect', { x: x + 30, y: y + 10, width: Math.min(140, width / 3), height: 8, rx: 4, class: 'roblox' }),
          svg('path', { d: `M${x} ${y + BAR + 4}H${x + width}`, class: 'edge' }),
        ]),
        ...roblox.map(([x, y, width, height]) =>
          svg('rect', { x, y, width, height, rx: width === height ? width / 2 : Math.min(6, height / 2), class: 'roblox' }),
        ),
        ...parts.values(),
      ]),
    );
  };

  return {
    root,
    show,
    point(id) {
      for (const [other, part] of parts) part.classList.toggle('pointed', other === id);
      root.classList.toggle('pointing', id !== null && parts.has(id));
    },
    light: (id, now) => parts.get(id)?.setAttribute('data-on', String(now)),
  };
}
