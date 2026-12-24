import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { button } from '../../ui/controls.ts';

const LONGEST = 2000;

const WHERE = {
  profile: ['.user-profile-header', 'append'],
  experience: ['.game-description-container', 'before'],
  community: ['.group-profile-header', 'append'],
} as const;

/** A note that only you can see, on a person, an experience or a community. */
export const notes: Run<'notes'> = async ({ vault, page, signal, place, first }) => {
  const { kind, id } = page as { kind: keyof typeof WHERE; id: number };
  const [selector, where] = WHERE[kind];
  const anchor = await first(selector);
  const key = `${kind}:${id}`;

  const add = button({ label: t('addNote'), icon: 'note', kind: 'quiet', size: 'small', onClick: () => edit(true) });
  const text = h('textarea', {
    'aria-label': t('note'),
    placeholder: t('notePlaceholder'),
    maxlength: LONGEST,
    rows: 3,
    onInput: () => void save(),
    onBlur: () => edit(false),
  });
  const root = h('div', { class: 'rn rn-notes' }, add, text);

  const edit = (open: boolean) => {
    text.hidden = !open && text.value.trim() === '';
    add.hidden = !text.hidden;
    if (open) text.focus();
  };
  const save = () => {
    // Read now, because the text can be drawn again before it is this save's turn.
    const value = text.value.trim();
    return vault.notes.update(({ [key]: _, ...others }) => (value ? { ...others, [key]: value } : others));
  };
  const draw = (saved: Record<string, string>) => {
    // Another tab must not change the text under someone who is typing.
    if (document.activeElement === text) return;
    text.value = saved[key] ?? '';
    edit(false);
  };
  draw(await vault.notes.get());
  vault.notes.onChange(draw, signal);
  place(root, where, anchor);
};
