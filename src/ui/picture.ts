import { h } from '../core/dom.ts';

/** A square picture that fades in when its address is known. One that the page shows already is simply there. */
export function picture(address: Promise<string | null> | string, shape: 'round' | 'square' = 'square'): HTMLElement {
  const frame = h('span', { class: `rn-picture rn-picture-${shape}` });
  if (typeof address === 'string') {
    frame.append(h('img', { class: 'rn-still', src: address, alt: '', decoding: 'sync' }));
    return frame;
  }
  address
    .then((src) => src && frame.append(h('img', { src, alt: '', loading: 'lazy', decoding: 'async' })))
    .catch(() => frame.classList.add('rn-picture-missing'));
  return frame;
}
