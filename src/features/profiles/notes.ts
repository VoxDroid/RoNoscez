import { h } from '../../core/dom.ts';
import { t } from '../../core/i18n.ts';
import type { Run } from '../../core/runtime.ts';
import { LONGEST_NOTE } from '../../core/vault.ts';
import { icon } from '../../ui/icons.ts';
import { at, shelf } from '../../ui/shelf.ts';

const PAUSE = 300;

const WHERE = {
  profile: '.user-profile-header',
  experience: '.game-calls-to-action',
  community: '.group-profile-header',
} as const;

/** The style sheet of the extension does not reach into a shadow root. The colours do. */
const STYLE = `
:is(button, textarea) { box-sizing: border-box; border: 0; border-radius: 8px; color: var(--rn-text); font: inherit; }
:is(button, textarea):focus-visible { outline: 2px solid var(--rn-accent); outline-offset: 2px; }
[hidden] { display: none !important; }
button { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 16px; background: var(--rn-fill); font-size: 13px; font-weight: 600; cursor: pointer; }
button:hover { background: var(--rn-fill-strong); }
svg { fill: none; stroke: currentcolor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
textarea { display: block; width: 100%; min-width: 0; max-width: min(100%, 640px); overflow-wrap: anywhere; padding: 10px 12px; background: var(--rn-fill); resize: vertical; field-sizing: content; unicode-bidi: plaintext; }
textarea::placeholder { color: var(--rn-faint); opacity: 1; }
`;

/**
 * A note on a person, an experience or a community. It stays in this browser.
 *
 * A closed shadow root keeps notes out of copies that a website makes of its
 * pages. It is no wall: scripts of the page can still see which keys are pressed,
 * and one that is after the notes can find them.
 */
export const notes: Run<'notes'> = async ({ vault, page, signal, place, first }) => {
  const { kind, id } = page as { kind: keyof typeof WHERE; id: number };
  const anchor = await first(WHERE[kind]);
  const note = vault.note(`${kind}:${id}`);

  let timer: ReturnType<typeof setTimeout> | undefined;
  /** What is saved, or null when that is not certain. */
  let kept: string | null = '';
  /**
   * Whether a person is at it. A script of the page cannot read the box, but it
   * can have the browser write into whatever has the focus.
   */
  let present = false;
  /** What a person wrote, or what was saved. */
  let written = '';
  const here = () => {
    present = true;
  };
  /** How many saves are on their way. */
  let saving = 0;

  const add = h(
    'button',
    {
      type: 'button',
      onClick: () => {
        here();
        edit(true);
      },
    },
    icon('note', 16),
    t('addNote'),
  );
  const text = h('textarea', {
    'aria-label': t('note'),
    placeholder: t('notePlaceholder'),
    maxlength: LONGEST_NOTE,
    rows: 3,
    onKeydown: here,
    // Whoever comes with the Tab key pressed that somewhere else, but lets go of it here.
    onKeyup: here,
    onPointerdown: here,
    onDrop: here,
    onInput: () => {
      if (!present) {
        text.value = written;
        return;
      }
      written = text.value;
      root.classList.add('rn-unsaved');
      clearTimeout(timer);
      timer = setTimeout(save, PAUSE);
    },
    onBlur: () => {
      save();
      // In another window for a moment, the box keeps its place, and dictation or a panel of signs goes on in it.
      if (shadow.activeElement !== text) present = false;
      edit(false);
    },
  });
  const root = h('div', { class: 'rn rn-notes' });
  const shadow = root.attachShadow({ mode: 'closed' });
  shadow.append(h('style', {}, STYLE), add, text);

  const edit = (open: boolean) => {
    text.hidden = !open && text.value.trim() === '';
    add.hidden = !text.hidden;
    root.classList.toggle('rn-open', !text.hidden);
    if (open) text.focus();
  };
  const save = () => {
    clearTimeout(timer);
    const value = text.value.trim();
    if (value === kept) {
      root.classList.remove('rn-unsaved');
      return;
    }
    kept = value;
    saving++;
    note
      .set(value)
      .then(() => {
        if (text.value.trim() === value) root.classList.remove('rn-unsaved');
      })
      .catch(() => {
        // It is not saved, so the next chance has to try again.
        kept = null;
      })
      .finally(() => {
        saving--;
      });
  };
  const draw = (saved: string) => {
    // Words that are not saved yet, or are on their way, are newer than this.
    if (saving > 0 || text.value.trim() !== kept) return;
    if (saved !== kept) text.value = saved;
    written = text.value;
    kept = saved;
    edit(shadow.activeElement === text);
  };
  draw(await note.get());
  note.onChange(draw, signal);
  // A tab that the browser had put to sleep may have missed a change.
  addEventListener('pageshow', () => void note.get().then(draw), { signal });
  // Whatever was typed last must not get lost when the page goes away.
  signal.addEventListener('abort', save);
  addEventListener('pagehide', save, { signal });
  // Whatever loads first, the note comes last.
  shelf(place, anchor, at('notes', root));
};
