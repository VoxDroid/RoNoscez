import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { LONGEST_NOTE } from '../../core/vault.ts';
import { icon } from '../../ui/icons.ts';

const PAUSE = 300;

const WHERE = {
  profile: ['.user-profile-header', 'append'],
  experience: ['.game-description-container', 'before'],
  community: ['.group-profile-header', 'append'],
} as const;

/** The style sheet of the extension does not reach into a shadow root. The colours do. */
const STYLE = `
:is(button, textarea) { box-sizing: border-box; border: 0; border-radius: 8px; color: var(--rn-text); font: inherit; }
:is(button, textarea):focus-visible { outline: 2px solid var(--rn-accent); outline-offset: 2px; }
[hidden] { display: none !important; }
button { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 8px; background: none; font-size: 13px; font-weight: 600; cursor: pointer; }
button:hover { background: var(--rn-hover); }
textarea { display: block; width: 100%; max-width: 640px; padding: 10px 12px; background: var(--rn-fill); resize: vertical; field-sizing: content; }
textarea::placeholder { color: var(--rn-faint); opacity: 1; }
`;

/**
 * A note that only you can see, on a person, an experience or a community.
 *
 * What people write about each other must not leak to the site, and everything
 * else in a page can be read by the scripts of that page. So notes sit in a
 * closed shadow root, which only this code can look into.
 */
export const notes: Run<'notes'> = async ({ vault, page, signal, place, first }) => {
  const { kind, id } = page as { kind: keyof typeof WHERE; id: number };
  const [selector, where] = WHERE[kind];
  const anchor = await first(selector);
  const key = `${kind}:${id}`;

  let timer: ReturnType<typeof setTimeout> | undefined;
  /** What is saved here, or null when that is not certain. */
  let kept: string | null = '';
  /** All notes, as of the last change in any tab. */
  let all: Record<string, string> = {};

  const add = h('button', { type: 'button', onClick: () => edit(true) }, icon('note', 16), t('addNote'));
  const text = h('textarea', {
    'aria-label': t('note'),
    placeholder: t('notePlaceholder'),
    maxlength: LONGEST_NOTE,
    rows: 3,
    onInput: () => {
      clearTimeout(timer);
      timer = setTimeout(() => save(), PAUSE);
    },
    onBlur: () => {
      save();
      edit(false);
    },
  });
  const root = h('div', { class: 'rn rn-notes' });
  const shadow = root.attachShadow({ mode: 'closed' });
  shadow.append(h('style', {}, STYLE), add, text);

  const edit = (open: boolean) => {
    text.hidden = !open && text.value.trim() === '';
    add.hidden = !text.hidden;
    if (open) text.focus();
  };
  const save = (last = false) => {
    clearTimeout(timer);
    // Read now, because the text can be drawn again before it is this save's turn.
    const value = text.value.trim();
    if (value === kept) return;
    kept = value;
    const change = ({ [key]: _, ...others }: Record<string, string>) => (value ? { ...others, [key]: value } : others);
    // A page that is closing has no time left to read first. It does get to write.
    const saved = last ? vault.notes.set(change(all)) : vault.notes.update(change);
    saved.catch(() => {
      // It is not saved, so the next chance has to try again.
      kept = null;
    });
  };
  const draw = (saved: Record<string, string>) => {
    all = saved;
    // Another tab must not change the text under someone who is typing.
    if (shadow.activeElement === text) return;
    text.value = saved[key] ?? '';
    kept = text.value;
    edit(false);
  };
  draw(await vault.notes.get());
  vault.notes.onChange(draw, signal);
  // Whatever was typed last must not get lost when the page goes away.
  signal.addEventListener('abort', () => save());
  addEventListener('pagehide', () => save(true), { signal });
  place(root, where, anchor);
};
