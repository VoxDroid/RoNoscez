import type { FeatureId } from '../../catalog.ts';
import type { Context } from '../../core/runtime.ts';
import { type Infer, id, map, obj, or, str } from '../../core/schema.ts';

const whole = map(str, Number);
const meta = obj({
  universeId: (value, path) => id(whole(value, path), path),
  placeId: (value, path) => id(whole(value, path), path),
  rootPlaceId: (value, path) => id(whole(value, path), path),
  placeName: or(str, ''),
});

export type ExperienceMeta = Infer<typeof meta>;

/** The ids that Roblox writes into every experience page. */
export async function experienceMeta<I extends FeatureId>({ first }: Context<I>): Promise<ExperienceMeta> {
  const element = await first('#game-detail-meta-data[data-universe-id]');
  return meta({ ...element.dataset });
}
