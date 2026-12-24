import { Batch } from '../core/batch.ts';
import type { Http } from '../core/http.ts';
import { obj, or, some, str } from '../core/schema.ts';
import { HOUR, url } from './shared.ts';

/** Where Roblox keeps its pictures. */
const PICTURE = /^https:\/\/[a-z0-9.-]+\.(?:rbxcdn|roblox)\.com\//;

export type ThumbnailKind =
  'GameIcon' | 'AvatarHeadShot' | 'Outfit' | 'BadgeIcon' | 'Asset' | 'BundleThumbnail' | 'GamePass' | 'GroupIcon';

export function thumbnails(http: Http) {
  const batch = new Batch<string, string>(
    async (keys) => {
      const body = keys.map((key) => {
        const [type, targetId, token] = key.split(':');
        return { requestId: key, type, targetId: Number(targetId), token, size: '150x150', format: 'Webp' };
      });
      const shape = obj({ data: some(obj({ requestId: str, state: str, imageUrl: or(str, '') })) });
      const { data } = await http.post(url('thumbnails', '/v1/batch'), body, shape);
      const ready = data.filter((entry) => entry.state === 'Completed' && PICTURE.test(entry.imageUrl));
      return new Map(ready.map((entry) => [entry.requestId, entry.imageUrl]));
    },
    100,
    HOUR,
  );

  return {
    /** A 150 px picture, or null while Roblox is still making or checking it. */
    get: (kind: ThumbnailKind, id: number) => batch.get(`${kind}:${id}`),

    /** The face of a player in a server, of whom Roblox does not say who it is. */
    player: (token: string) => batch.get(`AvatarHeadShot:0:${token}`),
  };
}
