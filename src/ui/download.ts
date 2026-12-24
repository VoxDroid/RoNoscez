import { h } from '../core/dom.ts';

/** Saves a text as a file on the computer. Nothing is sent anywhere. */
export function download(name: string, content: string, type: string): void {
  const address = URL.createObjectURL(new Blob([content], { type }));
  const link = h('a', { download: name });
  link.href = address;
  link.click();
  URL.revokeObjectURL(address);
}
