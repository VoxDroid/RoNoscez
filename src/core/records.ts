import type { FeatureId } from '../catalog.ts';
import type { Settings } from './settings.ts';

/** What writes something down by itself, without being asked each time. */
export const RECORDS: readonly [FeatureId, 'on' | 'remember'][] = [
  ['recentItems', 'on'],
  ['freshUpdates', 'on'],
  ['lastOnline', 'on'],
  ['serverBrowser', 'remember'],
  ['quickJoin', 'remember'],
];

const isOff = (settings: Settings, [id, option]: (typeof RECORDS)[number]): boolean =>
  option === 'on' ? !settings.on(id) : (settings.options(id) as Record<string, unknown>)[option] === false;

/**
 * Whoever said no to everything that 0.1.0 wrote down has said it to what came
 * after that too. Asked only once, right after the update from there.
 */
export async function keepRefusal(settings: Settings, before: string | undefined): Promise<void> {
  if (!before?.startsWith('0.1.')) return;
  const old = RECORDS.filter(([id]) => id !== 'freshUpdates');
  if (old.every((record) => isOff(settings, record))) await settings.set('freshUpdates', 'on', false);
}
