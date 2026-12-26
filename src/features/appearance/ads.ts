import { markRoot } from '../../core/root.ts';
import type { Run } from '../../core/runtime.ts';

/** Hides what somebody paid Roblox to show. The style sheet does it before the page is painted, so nothing jumps. */
export const hideAds: Run<'hideAds'> = ({ signal }) => {
  markRoot('data-rn-no-ads', () => '', signal);
};
