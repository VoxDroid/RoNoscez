import { h } from '../../core/dom.ts';
import type { Run } from '../../core/runtime.ts';

function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(color.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Black or white, whichever is easier to read on the colour. */
export function readableOn(color: string): '#ffffff' | '#111216' {
  const light = luminance(color);
  return 1.05 / (light + 0.05) >= (light + 0.05) / 0.056 ? '#ffffff' : '#111216';
}

/**
 * Changes Roblox's own design tokens, so that every part of the site follows,
 * including the parts that Roblox adds later.
 */
export function themeRule({ accent, black }: { accent: string; black: boolean }): string {
  const on = readableOn(accent);
  const colors = [
    `--color-action-emphasis-background:${accent}`,
    `--color-action-emphasis-foreground:${on}`,
    `--color-system-emphasis:${accent}`,
    // Behind quieter buttons, such as Join of a private server. Roblox's own words stay readable on a wash.
    `--color-action-soft-emphasis-background:color-mix(in srgb,${accent} 35%,transparent)`,
  ];
  // Some main buttons, as on the pages of communities, are not painted from tokens that could be changed.
  const button = 'body .MuiButton-containedPrimary:not(.Mui-disabled)';
  const wash = `color-mix(in srgb,${on} 12%,transparent)`;
  const rules = [
    `body{${colors.map((entry) => `${entry}!important`).join(';')}}`,
    `${button}{background:${accent}!important;color:${on}!important}`,
    `${button}:hover{background-image:linear-gradient(${wash},${wash})!important}`,
  ];
  if (black) {
    const surfaces = [
      '--color-surface-0:#000',
      '--color-surface-100:#0b0b0d',
      '--color-surface-200:#131316',
      '--color-surface-300:#1b1b1f',
      '--color-common-navigation-bar:#000',
    ];
    rules.push(`body.dark-theme{background:#000!important;${surfaces.map((entry) => `${entry}!important`).join(';')}}`);
  }
  return rules.join('');
}

export const theme: Run<'theme'> = ({ options, place }) => {
  place(h('style', {}, themeRule(options)), 'append', document.documentElement);
};
