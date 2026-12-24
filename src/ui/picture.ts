import { h } from '../core/dom.ts';

/** A square picture that fades in when its address is known. */
export function picture(address: Promise<string | null>, shape: 'round' | 'square' = 'square'): HTMLElement {
  const frame = h('span', { class: `rn-picture rn-picture-${shape}` });
  address
    .then((src) => src && frame.append(h('img', { src, alt: '', loading: 'lazy', decoding: 'async' })))
    .catch(() => frame.classList.add('rn-picture-missing'));
  return frame;
}
