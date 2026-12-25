import type { Http } from '../core/http.ts';
import { id, map, obj, some, str } from '../core/schema.ts';
import { url } from './shared.ts';

const worn = map(obj({ assets: some(obj({ id, name: str, assetType: obj({ id }) })) }), ({ assets }) =>
  assets.map((asset) => ({ id: asset.id, name: asset.name, type: asset.assetType.id })),
);

export function avatar(http: Http) {
  return {
    /** Everything that the person who is signed in wears at this moment. */
    worn: (signal?: AbortSignal) => http.get(url('avatar', '/v2/avatar/avatar'), worn, { ttl: 0, signal }),
  };
}
