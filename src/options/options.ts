import { CATALOG, FEATURE_IDS, type FeatureId, type OptionSpec, SECTIONS, type Section } from '../catalog.ts';
import { FRIENDS_ACCESS } from '../core/access.ts';
import { type Child, fill, h } from '../core/dom.ts';
import { full } from '../core/format.ts';
import { hideWord, sameMaker, unhideMaker, unhideWord } from '../core/hiding.ts';
import { language, type MessageKey, plural, t } from '../core/i18n.ts';
import { direction } from '../core/language.ts';
import type { PageKind } from '../core/router.ts';
import { LONGEST_TEXT, type OptionValue, Settings } from '../core/settings.ts';
import { ASK_PAGE } from '../core/settings-page.ts';
import { forSettings, readTexts, speakIn } from '../core/speech.ts';
import {
  type Cell,
  createVault,
  eraseVault,
  exportVault,
  importVault,
  LONGEST_WORD,
  type Rules,
  type Vault,
} from '../core/vault.ts';
import { AUTOMATIC, CURRENCIES, isBare, type Price, readRate, worthOf } from '../core/worth.ts';
import { button, linkButton, onceButton, searchBox, select, toggle } from '../ui/controls.ts';
import { download } from '../ui/download.ts';
import { eye } from '../ui/eye.ts';
import { type IconName, icon } from '../ui/icons.ts';
import { empty } from '../ui/layout.ts';
import { toast } from '../ui/overlays.ts';
import { LANGUAGE_NAMES } from './languages.ts';
import { type Sketch, sketch } from './sketch.ts';
import { PRIVACY, SOURCE, welcome } from './welcome.ts';

type View = Section | 'privacy';
const VIEWS: readonly View[] = [...SECTIONS, 'privacy'];
const ICONS: Record<View, IconName> = {
  experiences: 'play',
  servers: 'server',
  home: 'search',
  profiles: 'person',
  marketplace: 'bag',
  communities: 'users',
  appearance: 'contrast',
  privacy: 'lock',
};

/** How long after it is drawn the toolbar window may still turn to another section, in milliseconds. */
const SOON = 300;

/** Whether the page started over because of another language. */
const CHOSE = 'chose-language';
/** What was to be said when it started over. */
const SAY = 'say';

const text = (key: string) => t(key as MessageKey);

const DONE = { backupLoaded: () => t('backupLoaded'), eraseDone: () => t('eraseDone') };
const isDone = (key: string | null): key is keyof typeof DONE => key !== null && Object.hasOwn(DONE, key);

let forgetting: ReturnType<typeof setTimeout> | undefined;

/**
 * Does something with all data, and says when it is done. If that brings
 * another language, the page starts over in the middle of it, and says it then.
 */
async function sayDone(done: keyof typeof DONE, work: () => Promise<boolean>): Promise<boolean | null> {
  // What was done a moment ago must not take this one along.
  clearTimeout(forgetting);
  sessionStorage.setItem(SAY, done);
  const worked = await work().catch(() => {
    toast(t('error_server'), 'warning');
    return null;
  });
  if (worked) toast(DONE[done](), 'check');
  // By then the page has started over, if it does.
  forgetting = setTimeout(() => sessionStorage.removeItem(SAY), worked ? 1000 : 0);
  return worked;
}

/** A line with a title, an explanation and something to press. */
function line(title: string, about: string, ...controls: Node[]): HTMLElement {
  return h('div', { class: 'line' }, h('div', {}, h('h3', {}, title), about && h('p', {}, about)), controls);
}

/** What is written on the page about what is saved, for the search. */
const YOUR_DATA = [
  'section_privacy',
  'section_privacy_about',
  'data_pins',
  'data_notes',
  'data_history',
  'data_spent',
  'data_hidden',
  'data_watched',
  'data_people',
  'data_layout',
  'data_friends',
  'data_seen',
  'backup',
  'reset',
  'erase',
] as const satisfies readonly MessageKey[];

/** Where a note is about, by the number that was in that address. */
const PAGE_OF = {
  profile: (id: string) => `users/${id}/profile`,
  experience: (id: string) => `games/${id}`,
  community: (id: string) => `communities/${id}`,
};

const inPopup = () => document.documentElement.classList.contains('popup');

/** For what does not work in the toolbar window. */
function inTab(label: string, view: View): HTMLElement {
  const link = linkButton({ label, size: 'small', href: `/options.html#${view}` });
  link.target = '_blank';
  return link;
}

/**
 * The section with most of what runs on the page behind the toolbar window.
 * Nothing where that is no page of Roblox, or nothing runs there in particular.
 */
async function sectionBehind(): Promise<Section | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const kind: PageKind = await chrome.tabs.sendMessage(tab?.id as number, ASK_PAGE);
  const here = FEATURE_IDS.map((id) => CATALOG[id]).filter(({ pages }) => pages !== 'all' && pages.includes(kind));
  const count = (section: Section) => here.filter((spec) => spec.section === section).length;
  // Of two with as many, the later one: an inventory is more for the Marketplace than for private servers.
  const most = SECTIONS.toReversed().sort((a, b) => count(b) - count(a))[0] as Section;
  return count(most) > 0 ? most : undefined;
}

/** What the two controls of _Real money_ share. */
interface Cost {
  /** What Roblox asks for Robux here, as far as it was looked up. This page cannot ask. */
  price: Price | null;
  /** Writes it again below the field, for another currency. */
  retell: (currency: string) => void;
  /** The list of currencies, which does not count while an own price names its own. */
  list: HTMLSelectElement;
}

/** What the settings of _Real money_ come to, so that nobody has to guess how they were read. */
function comesTo(rate: string, currency: string, { price }: Cost): string {
  const found = worthOf(rate, currency, price);
  return found ? `${t('robuxAmount', full(1000))} ≈ ${found.write(1000)}` : t('priceLater');
}

function currencyControl(label: string, chosen: string, cost: Cost, save: (next: string) => void): HTMLElement {
  const { price } = cost;
  const names = new Intl.DisplayNames(language(), { type: 'currency' });
  const own = price ? `${t('currencyOfRoblox')} (${price.code})` : t('currencyOfRoblox');
  const choices = [
    { value: AUTOMATIC, label: own },
    ...CURRENCIES.map((code) => ({ value: code, label: `${code} · ${names.of(code)}` })),
  ];
  const control = select(label, choices, chosen, (next) => {
    save(next);
    cost.retell(next);
  });
  cost.list = control.querySelector('select') as HTMLSelectElement;
  return control;
}

function optionControl(settings: Settings, id: FeatureId, key: string, spec: OptionSpec, cost: Cost): HTMLElement {
  const label = text(`f_${id}_o_${key}`);
  const value = (settings.options(id) as Record<string, OptionValue>)[key];
  const save = (next: OptionValue) => void settings.set(id, key, next);
  if (id === 'lastOnline') {
    // The question of the browser can close the toolbar window, and the answer is lost. A tab stays.
    if (!value && inPopup()) return inTab(t('turnOnInTab'), 'profiles');
    const control = toggle(label, value === true, async (on) => {
      // The browser only shows its question right after a click. The background script
      // gives the permission back once this is off.
      const allowed = on && (await chrome.permissions.request(FRIENDS_ACCESS).catch(() => false));
      control.setAttribute('aria-checked', String(allowed));
      save(allowed);
    });
    return control;
  }
  if (spec.type === 'toggle') return toggle(label, value === true, save);
  if (spec.type === 'currency') return currencyControl(label, String(value), cost, save);
  if (spec.type === 'choice') {
    const choices = spec.values.map((choice) => ({ value: choice, label: text(`f_${id}_o_${key}_${choice}`) }));
    return select(label, choices, String(value), save);
  }
  const about =
    spec.type === 'color'
      ? { type: 'color' }
      : { type: 'text', maxlength: LONGEST_TEXT, placeholder: text(`f_${id}_o_${key}_hint`) };
  let saving: ReturnType<typeof setTimeout> | undefined;
  const input = h('input', { ...about, 'aria-label': label, value: String(value), onChange: () => save(input.value.trim()) });
  if (spec.type === 'color') return input;
  // What it comes to, so that nobody has to guess how it was read.
  // It belongs to the field, so it is read out with it, and not at every key.
  const result = h('small', { id: `${id}-${key}-result`, dir: 'ltr' });
  input.setAttribute('aria-describedby', result.id);
  const show = () => {
    const read = readRate(input.value);
    input.toggleAttribute('data-wrong', input.value.trim() !== '' && !read);
    input.setAttribute('aria-invalid', String(input.hasAttribute('data-wrong')));
    result.textContent = input.hasAttribute('data-wrong') ? '' : comesTo(input.value, currency, cost);
    // A bare number is money in the chosen currency.
    cost.list.disabled = read !== null && !isBare(read);
  };
  let { currency } = settings.options('realMoney');
  cost.retell = (next) => {
    currency = next;
    show();
  };
  input.addEventListener('input', () => {
    show();
    // Whoever closes the window right after typing has said it too.
    clearTimeout(saving);
    saving = setTimeout(() => save(input.value.trim()), 300);
  });
  show();
  return h('div', { class: 'written' }, input, result);
}

/** Hides by words in the name, and says what is hidden that way. Creators come here from the button after hiding one of theirs. */
function hidingRules(vault: Vault): HTMLElement {
  const input = h('input', {
    type: 'text',
    maxlength: LONGEST_WORD,
    'aria-label': t('hiddenWord'),
    placeholder: t('hiddenWord'),
    autocomplete: 'off',
    onKeydown: (event: KeyboardEvent) => event.key === 'Enter' && !event.isComposing && add(),
  });
  const add = () => {
    void hideWord(vault, input.value);
    input.value = '';
    input.focus();
  };
  const list = h('ul', { class: 'words' });
  const chip = (label: string, remove: () => Promise<unknown>) =>
    h(
      'li',
      { class: 'word' },
      h('span', {}, label),
      onceButton({
        label: t('remove', label),
        icon: 'close',
        kind: 'quiet',
        size: 'small',
        iconOnly: true,
        onClick: () => {
          input.focus();
          void remove();
        },
      }),
    );
  const draw = ({ words, makers }: Rules) =>
    fill(
      list,
      words.map((word) => chip(word, () => unhideWord(vault, word))),
      makers.map((maker) => chip(t('by', maker.name), () => unhideMaker(vault, maker))),
    );
  void vault.rules.get().then(draw);
  vault.rules.onChange(draw, new AbortController().signal);
  return h(
    'div',
    { class: 'hiding' },
    h('div', { class: 'written' }, input, button({ label: t('hide'), size: 'small', onClick: add })),
    list,
  );
}

interface Row {
  root: HTMLElement;
  /** Turns it on or off, as its switch does. */
  press: () => void;
}

function feature(settings: Settings, id: FeatureId, map: Sketch, cost: Cost, more?: HTMLElement): Row {
  const title = text(`f_${id}`);
  const specs = Object.entries(CATALOG[id].options);
  const options = h(
    'div',
    { class: 'options', hidden: !settings.on(id) },
    specs.map(([key, spec]) =>
      h(
        'div',
        // Without hidden experiences, the cards have no Hide button, whatever this says.
        { class: id === 'cardActions' && key === 'hide' ? 'line needs-hiding' : 'line' },
        h('span', {}, text(`f_${id}_o_${key}`)),
        optionControl(settings, id, key, spec, cost),
      ),
    ),
    more,
  );
  const change = (on: boolean) => {
    options.hidden = !on;
    map.light(id, on);
    // The permission goes back with it, so this has to be chosen again.
    if (id === 'lastOnline' && !on) options.querySelector('[role=switch]')?.setAttribute('aria-checked', 'false');
    void settings.set(id, 'on', on);
  };
  const flip = toggle(title, settings.on(id), change);
  const press = () => {
    const on = flip.getAttribute('aria-checked') !== 'true';
    flip.setAttribute('aria-checked', String(on));
    // As after a press on the switch, or the page takes its own change for one from elsewhere and draws all anew.
    flip.focus({ preventScroll: true });
    change(on);
  };
  const point = () => {
    map.show(CATALOG[id].section);
    map.point(id);
  };
  const root = h(
    'div',
    { class: 'setting feature', onPointerenter: point, onPointerleave: () => map.point(null), onFocusin: point },
    line(title, text(`f_${id}_about`), flip),
    (specs.length > 0 || more) && options,
  );
  // The words belong to the switch, so they are a larger place to press.
  (root.querySelector('.line > div') as HTMLElement).addEventListener('click', (event) => event.isTrusted && press());
  map.light(id, settings.on(id));
  return { root, press };
}

function head(view: View): HTMLElement {
  return h('header', { class: 'section-head' }, h('h2', {}, text(`section_${view}`)), h('p', {}, text(`section_${view}_about`)));
}

/** Brings back what was just removed. */
type Back = () => Promise<unknown>;

/** Says that something is gone, with the way back to it. */
function removed(what: string, back: Back, then: () => Promise<unknown>, about?: 'person'): void {
  // When it cannot be saved, the message says so.
  toast(t('removed', what), 'check', () => void back().then(then, () => undefined), about);
}

/** Takes what is meant out of a list that is saved, and gives the way to put it back where it was. */
async function take<S, E>(
  cell: Cell<S>,
  list: (saved: S) => readonly E[],
  put: (saved: S, next: E[]) => S,
  meant: (entry: E) => boolean,
): Promise<Back> {
  let at = 0;
  let taken: E[] = [];
  const others = (saved: S) => list(saved).filter((entry) => !meant(entry));
  await cell.update((saved) => {
    at = list(saved).findIndex(meant);
    taken = list(saved).filter(meant);
    return put(saved, others(saved));
  });
  return () => cell.update((saved) => put(saved, others(saved).toSpliced(at, 0, ...taken)));
}

/** The same for a cell that is nothing but the list. */
const takeOut = <E>(cell: Cell<E[]>, meant: (entry: E) => boolean) =>
  take(
    cell,
    (list) => list,
    (_, next) => next,
    meant,
  );

/**
 * Forgets all that a cell keeps, and gives the way to have it back. What was
 * saved there since stays, and `join` says how the old goes with it.
 */
const whole =
  <T>(cell: Cell<T>, join: (before: T, now: T) => T = (_, now) => now) =>
  async (): Promise<Back> => {
    const before = await cell.get();
    await cell.clear();
    // What the cell gives while nothing is written in it.
    const nothing = JSON.stringify(await cell.get());
    return () => cell.update((now) => (JSON.stringify(now) === nothing ? before : join(before, now)));
  };

/** For a list with the newest first: what is not there again follows, as far as there is room. */
const behind =
  <E>(key: (entry: E) => unknown) =>
  (before: E[], now: E[]) => [...now, ...before.filter((old) => !now.some((entry) => key(entry) === key(old)))];

interface Entry {
  label: string;
  /** What is shown, where that is more than the label. */
  shown?: Child;
  /** What is called removed afterwards, where the label is too much to say again. */
  name?: string;
  /** That names nobody and nothing, so streamer mode has nothing to cover. */
  unnamed?: boolean;
  remove: () => Promise<Back>;
}

function saved(title: string, about: string, entries: readonly Entry[], redraw: () => Promise<void>): HTMLElement {
  const list = h(
    'ul',
    { class: 'entries' },
    entries.map(({ label, shown = label, name = label, unnamed, remove }) =>
      h(
        'li',
        {},
        h('span', {}, shown),
        onceButton({
          label: t('remove', label),
          icon: 'close',
          kind: 'quiet',
          size: 'small',
          iconOnly: true,
          onClick: async (event) => {
            const all = () => [...document.querySelectorAll<HTMLElement>('.entries button')];
            const index = all().indexOf(event.currentTarget as HTMLElement);
            // When it could not be saved, the message says so and the entry stays.
            const back = await remove().catch(() => undefined);
            await redraw();
            // The keyboard goes back to what comes back.
            const then = () => redraw().then(() => all()[index]?.focus());
            if (back) removed(name, back, then, unnamed ? undefined : 'person');
            // The button is gone, so carry on at the next one instead of at the top of the page.
            (all()[index] ?? all().at(-1) ?? document.querySelector<HTMLElement>('nav [aria-current]'))?.focus();
          },
        }),
      ),
    ),
  );
  const count = entries.length > 0 ? plural('entries', entries.length) : t('data_nothing');
  return h('div', { class: 'setting' }, line(title, [about, count].filter(Boolean).join(' ')), entries.length > 0 && list);
}

/** A button that has to be pressed twice, for what cannot be undone. */
function risky(label: string, sure: string, run: () => void): HTMLButtonElement {
  const element = button({
    label,
    size: 'small',
    onClick: (event) => {
      // The second half of a double click is not a second thought.
      if (event.detail > 1) return;
      const again = element.classList.toggle('danger');
      element.textContent = again ? sure : label;
      if (!again) run();
    },
  });
  // Neither is a key that is held down.
  element.addEventListener('keydown', (event) => event.repeat && event.preventDefault());
  element.addEventListener('blur', () => {
    element.classList.remove('danger');
    element.textContent = label;
  });
  return element;
}

function pickFile(): Promise<File | undefined> {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept: '.json' });
    input.addEventListener('change', () => resolve(input.files?.[0]));
    input.click();
  });
}

async function data(vault: Vault, settings: Settings, redraw: () => Promise<void>, languages: HTMLElement): Promise<HTMLElement> {
  const [
    pins,
    hidden,
    notes,
    servers,
    items,
    friends,
    seen,
    spent,
    watched,
    circles,
    visits,
    shelves,
    folders,
    rows,
    menu,
    tidy,
    rules,
  ] = await Promise.all([
    vault.pins.get(),
    vault.hidden.get(),
    vault.notes(),
    vault.servers.get(),
    vault.items.get(),
    vault.friends.get(),
    vault.seen.get(),
    vault.spent.get(),
    vault.watched.get(),
    vault.circles.get(),
    vault.visits.get(),
    vault.shelves.get(),
    vault.folders.get(),
    vault.rows.get(),
    vault.menu.get(),
    vault.tidy.get(),
    vault.rules.get(),
  ]);
  const arranged =
    shelves.length +
    folders.length +
    [rows, menu].filter(({ order, hidden }) => order.length + hidden.length > 0).length +
    Object.values(tidy).flat().length;
  const experiences = (cell: 'pins' | 'hidden', list: typeof pins): Entry[] =>
    list.map((entry) => {
      // Before 0.4.0, some were saved without a name.
      const called = entry.name || t('noteOn_experience', String(entry.placeId));
      const href = `https://www.roblox.com/${PAGE_OF.experience(String(entry.placeId))}`;
      return {
        label: called,
        // Then only the number is known, so it leads to where that can be seen.
        shown: entry.name || h('a', { href, target: '_blank', rel: 'noopener' }, called),
        remove: () => takeOut(vault[cell], (other) => other.universeId === entry.universeId),
      };
    });
  const written = Object.entries(notes).map(([about, note]): Entry => {
    const [kind, id] = about.split(':') as [keyof typeof PAGE_OF, string];
    const who = t(`noteOn_${kind}`, id);
    const href = `https://www.roblox.com/${PAGE_OF[kind](id)}`;
    return {
      label: `${who}: ${note}`,
      // Only the number is known, so it leads to where that can be seen.
      shown: [h('a', { href, target: '_blank', rel: 'noopener' }, who), `: ${note}`],
      name: t('note'),
      unnamed: true,
      remove: async () => {
        const cell = vault.note(about);
        const before = await cell.get();
        await cell.set('');
        // A newer one that was written meanwhile stays.
        return () => cell.update((now) => now || before);
      },
    };
  });
  /** Something that is only counted here, with a button to forget it. */
  const kept = (title: string, about: string, count: number, ...forget: (() => Promise<Back>)[]) => {
    const clear = async () => {
      const backs = await Promise.all(forget.map((one) => one())).catch(() => undefined);
      await redraw();
      // The keyboard goes back to "Clear", which is there again with what it forgot.
      const then = () =>
        redraw().then(() =>
          [...document.querySelectorAll('.kept')]
            .find((block) => block.querySelector('h3')?.textContent === title)
            ?.querySelector('button')
            ?.focus(),
        );
      if (backs) removed(title, () => Promise.all(backs.map((back) => back())), then);
    };
    return h(
      'div',
      { class: 'setting kept' },
      line(
        title,
        `${about} ${count > 0 ? plural('entries', count) : t('data_nothing')}`,
        ...(count > 0 ? [button({ label: t('clear'), size: 'small', onClick: () => void clear() })] : []),
      ),
    );
  };

  const save = async () =>
    download(`ronoscez-${new Date().toISOString().slice(0, 10)}.json`, await exportVault(vault), 'application/json');
  const load = async () => {
    const file = await pickFile();
    if (!file) return;
    const words = await file.text();
    const worked = await sayDone('backupLoaded', () => importVault(vault, chrome.storage.local, words));
    if (worked) await settings.load();
    else if (worked === false) toast(t('backupBad'), 'warning');
    void redraw();
  };
  return h(
    'section',
    {},
    // Nothing of this is on Roblox, so there is no picture of it, only the one who keeps it.
    h('div', { class: 'place' }, head('privacy'), h('div', { class: 'watching' }, eye(2, 320))),
    h(
      'div',
      { class: 'cards' },
      saved(t('data_pins'), '', experiences('pins', pins), redraw),
      saved(
        t('data_hidden'),
        '',
        [
          ...rules.words.map((word) => ({
            label: `“${word}”`,
            remove: () =>
              take(
                vault.rules,
                (saved) => saved.words,
                (saved, words) => ({ ...saved, words }),
                (other) => other === word,
              ),
          })),
          ...rules.makers.map((maker) => ({
            label: t('by', maker.name),
            name: maker.name,
            remove: () =>
              take(
                vault.rules,
                (saved) => saved.makers,
                (saved, makers) => ({ ...saved, makers }),
                sameMaker(maker),
              ),
          })),
          ...experiences('hidden', hidden),
        ],
        redraw,
      ),
      saved(t('data_notes'), '', written, redraw),
      saved(
        t('data_watched'),
        '',
        watched.map((entry) => ({
          label: entry.name,
          remove: () => takeOut(vault.watched, (other) => other.id === entry.id && other.type === entry.type),
        })),
        redraw,
      ),
      kept(
        t('data_people'),
        t('data_people_about'),
        Object.values(circles).reduce((sum, { favorites, labels }) => sum + favorites.length + labels.length, 0),
        whole(vault.circles),
      ),
      kept(
        t('data_history'),
        t('data_history_about'),
        servers.length + items.length + Object.keys(visits).length,
        whole(
          vault.servers,
          behind((server) => server.serverId),
        ),
        whole(
          vault.items,
          behind((item) => `${item.type}:${item.id}`),
        ),
        whole(vault.visits, (before, now) => ({ ...before, ...now })),
      ),
      kept(
        t('data_layout'),
        t('data_layout_about'),
        arranged,
        whole(vault.shelves),
        whole(vault.folders),
        whole(vault.rows),
        whole(vault.menu),
        whole(vault.tidy),
      ),
      kept(t('data_friends'), t('data_friends_about'), friends.length, whole(vault.friends)),
      kept(t('data_seen'), t('data_seen_about'), Object.keys(seen.people).length, async () => {
        const { people } = await vault.seen.get();
        await vault.seen.update((now) => ({ ...now, people: {} }));
        // Who was seen since then was seen later.
        return () => vault.seen.update((now) => ({ ...now, people: { ...people, ...now.people } }));
      }),
      kept(t('data_spent'), t('data_spent_about'), spent.list.length, whole(vault.spent)),
      h(
        'div',
        { class: 'setting' },
        line(
          t('backup'),
          t('backup_about'),
          // Choosing a file closes the toolbar window in Firefox, and the choice with it.
          inPopup() ? inTab(t('backupLoad'), 'privacy') : risky(t('backupLoad'), t('backupLoadSure'), () => void load()),
          button({ label: t('backupSave'), size: 'small', onClick: () => void save() }),
        ),
      ),
      h(
        'div',
        { class: 'setting' },
        line(
          t('reset'),
          t('reset_about'),
          button({
            label: t('reset'),
            size: 'small',
            onClick: () =>
              void Promise.all([
                settings.reset(),
                vault.rows.set({ order: [], hidden: [] }),
                vault.menu.set({ order: [], hidden: [] }),
              ]).then(() => {
                void redraw();
                toast(t('resetDone'));
              }),
          }),
        ),
      ),
      h(
        'div',
        { class: 'setting' },
        line(
          t('erase'),
          t('erase_about'),
          risky(t('erase'), t('eraseSure'), async () => {
            // Nothing may be saved until it is done, or that would be erased with the rest.
            document.body.inert = true;
            const worked = await sayDone('eraseDone', () => eraseVault(chrome.storage.local).then(() => true)).finally(() => {
              document.body.inert = false;
            });
            // A chosen language is gone too. Only now the page starts over, so that nothing cuts the erasing off.
            if (worked && (languages.querySelector('select') as HTMLSelectElement).value !== (await vault.language.get()))
              return location.reload();
            await settings.load();
            void redraw();
          }),
        ),
      ),
    ),
  );
}

/** Notes where somebody is in Your data, and gives the way back there once it is drawn anew. */
function place(main: HTMLElement): () => void {
  const blocks = () => [...main.querySelectorAll('.setting, .colophon')];
  const called = (control: Element) => control.getAttribute('aria-label') ?? control.textContent;
  const scrolled = blocks().map((block) => block.querySelector('.entries')?.scrollTop);
  const held = document.activeElement as Element;
  const at = blocks().findIndex((block) => block.contains(held));
  const name = called(held);
  return () => {
    const now = blocks();
    for (const [index, block] of now.entries()) {
      const list = block.querySelector('.entries');
      if (list) list.scrollTop = scrolled[index] ?? 0;
    }
    const controls = [...(now[at]?.querySelectorAll<HTMLElement>('a, button, select') ?? [])];
    controls.find((control) => called(control) === name)?.focus({ preventScroll: true });
  };
}

/** Draws the settings into the page. The toolbar window shows the same thing, only narrower. */
export async function start(root: HTMLElement): Promise<void> {
  // The toolbar window opens at the section for the page behind it. That is asked for at once and never waited for.
  const behind = location.search === '?popup' && !location.hash ? sectionBehind().catch(() => undefined) : undefined;
  const vault = createVault(chrome.storage.local, { failed: () => toast(t('notSaved'), 'warning') });
  const spoken = await speakIn(await forSettings(vault), readTexts);
  const settings = await new Settings(vault.settings).load();
  const cost: Cost = { price: (await vault.price.get()).price, retell: () => undefined, list: h('select') };
  const main = h('main');
  /** Says how many settings a search finds, for those who do not see it. */
  const said = h('p', { class: 'rn-hidden', role: 'status' });
  let query = '';

  const current = (): View => VIEWS.find((view) => `#${view}` === location.hash) ?? 'experiences';
  const rows = new Map<FeatureId, Row>();
  const caption = h('p', { class: 'caption', 'aria-hidden': 'true' }, t('sketchHint'));
  const map = sketch({
    on: (id) => settings.on(id),
    over: (id) => {
      map.point(id);
      caption.textContent = id ? text(`f_${id}`) : t('sketchHint');
      for (const [other, row] of rows) row.root.classList.toggle('pointed', other === id);
    },
    press: (id) => {
      const row = rows.get(id);
      if (row) {
        row.press();
        row.root.scrollIntoView({ block: 'nearest' });
        return;
      }
      // A search leaves settings out of the list, but not out of the picture.
      const on = !settings.on(id);
      map.light(id, on);
      void settings.set(id, 'on', on);
    },
  });
  /** The settings, next to a picture of where they are on Roblox. */
  const features = (ids: readonly FeatureId[], top?: HTMLElement) => {
    rows.clear();
    map.show(CATALOG[ids[0] as FeatureId].section);
    for (const id of ids)
      rows.set(id, feature(settings, id, map, cost, id === 'hiddenExperiences' ? hidingRules(vault) : undefined));
    return h(
      'section',
      {},
      h('div', { class: 'place' }, top, map.root, caption),
      h(
        'div',
        { class: 'cards' },
        [...rows.values()].map((row) => row.root),
      ),
    );
  };

  const links = VIEWS.map((view) =>
    h('a', { href: `#${view}`, onClick: () => query && leaveSearch() }, icon(ICONS[view]), text(`section_${view}`)),
  );
  /** Everything that is written on a setting. */
  const words = (id: FeatureId) => {
    const options = Object.entries(CATALOG[id].options).flatMap(([key, spec]) => [
      key,
      ...(spec.type === 'choice' ? spec.values.map((value) => `${key}_${value}`) : []),
    ]);
    const keys = [`f_${id}`, `f_${id}_about`, ...options.map((option) => `f_${id}_o_${option}`)];
    // The field for words is no option, and has words of its own.
    if (id === 'hiddenExperiences') keys.push('hiddenWord');
    return keys.map(text).join(' ');
  };
  const fits = (words: string) => words.toLocaleLowerCase(spoken).includes(query);
  /** What the whole page has to know about the settings. The style sheet does the rest. */
  const mark = () => {
    const { classList } = document.documentElement;
    classList.toggle('no-hiding', !settings.on('hiddenExperiences'));
    classList.toggle('streamer', settings.on('streamerMode') && settings.options('streamerMode').names);
  };
  let turn = 0;
  /** Whether something was saved since the page was last drawn. */
  let stale = false;
  chrome.storage.local.onChanged.addListener(() => {
    stale = true;
  });
  const draw = async (): Promise<void> => {
    stale = false;
    mark();
    const mine = ++turn;
    const view = current();
    const held = document.activeElement;
    const inside = main.contains(held);
    for (const [index, link] of links.entries()) {
      if (!query && VIEWS[index] === view) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (query) {
      const found = FEATURE_IDS.filter((id) => fits(words(id)));
      // What is saved, backups and deleting are no features, and people look for them all the same.
      const data =
        fits(YOUR_DATA.map((key) => t(key)).join(' ')) && linkButton({ label: t('section_privacy'), href: '#privacy' });
      // On Your data itself the address stays the same, and nothing else would end the search.
      if (data) data.addEventListener('click', leaveSearch);
      fill(
        main,
        data && h('div', { class: 'elsewhere' }, data),
        found.length > 0 ? features(found) : !data && empty(t('noSettings', query), 'search'),
      );
      said.textContent =
        found.length > 0 ? plural('settingsFound', found.length) : data ? t('section_privacy') : t('noSettings', query);
    } else if (view === 'privacy') {
      const section = await data(vault, settings, refresh, languages);
      // Something else may have been chosen while the storage was read.
      if (mine !== turn) return;
      fill(main, section);
    } else {
      const here = FEATURE_IDS.filter((id) => CATALOG[id].section === view);
      fill(main, features(here, head(view)));
    }
    const { version } = chrome.runtime.getManifest();
    // The version leads to what is new in it, wherever a language puts it in the sentence.
    const [before, after] = t('about', '\n').split('\n');
    const notes = `${SOURCE}/releases/tag/v${version}`;
    (main.querySelector('.cards') ?? main).append(
      h(
        'p',
        { class: 'colophon' },
        before,
        h('a', { href: notes, target: '_blank', rel: 'noopener' }, version),
        after,
        ' ',
        h('a', { href: PRIVACY, target: '_blank', rel: 'noopener' }, t('privacyPolicy')),
        ' · ',
        h('a', { href: SOURCE, target: '_blank', rel: 'noopener' }, t('sourceCode')),
        languages,
      ),
    );
    // What was pressed is gone with the rest. The keyboard goes on at the top of the new list instead of at the top of the page.
    if (inside && !held?.isConnected) {
      const title = main.querySelector('h2');
      if (title) title.tabIndex = -1;
      // What a search finds has no title.
      (title ?? main.querySelector<HTMLElement>('[role=switch]'))?.focus({ preventScroll: true });
    }
  };

  /** Draws Your data anew, if that is what is shown. */
  const refresh = async () => {
    if (!query && current() === 'privacy') await draw();
  };
  // What was saved while this tab was away. Not at every save, or the list would keep fading in. And not
  // for nothing: whoever followed a link from a list carries on where they were.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !stale || query || current() !== 'privacy') return;
    const back = place(main);
    void draw().then(back);
  });

  const chosen = await vault.language.get();
  let choosing: ReturnType<typeof setTimeout> | undefined;
  const languages = select(
    t('languageOf'),
    // Everybody has to find their own language, whatever the page speaks right now.
    [{ value: '', label: t('languageSame') }, ...Object.entries(LANGUAGE_NAMES).map(([value, label]) => ({ value, label }))],
    chosen,
    (next) => {
      clearTimeout(choosing);
      // From the keyboard, every key on the way to a language is a choice already.
      choosing = setTimeout(async () => {
        await vault.language.set(next);
        sessionStorage.setItem(CHOSE, '1');
        // Every word on the page changes, so it starts over.
        location.reload();
      }, 500);
    },
  );

  vault.price.onChange((now) => {
    cost.price = now.price;
    cost.retell(settings.options('realMoney').currency);
  }, new AbortController().signal);
  // A backup can bring another choice, and deleting everything takes it away.
  vault.language.onChange((now) => {
    const list = languages.querySelector('select') as HTMLSelectElement;
    // One that was chosen elsewhere is spoken here too. Not while everything is being deleted: that
    // waits for what other tabs are saving, and starting over would cut it off.
    if (list.value !== now && !document.body.inert) location.reload();
  }, new AbortController().signal);

  const search = searchBox(t('searchSettings'), (value) => {
    query = value.toLocaleLowerCase(spoken);
    void draw();
  });
  const leaveSearch = () => {
    query = '';
    (search.querySelector('input') as HTMLInputElement).value = '';
    void draw();
  };
  addEventListener('hashchange', () => {
    leaveSearch();
    // Another section starts at its top. In the toolbar window it is the body that scrolls.
    scrollTo(0, 0);
    document.body.scrollTop = 0;
  });
  settings.onChange(() => {
    mark();
    // Something else changed a setting, unless the person is busy with one right here.
    if (!document.hasFocus() || !main.contains(document.activeElement)) void draw();
  }, new AbortController().signal);

  document.title = `RoNoscez · ${t('settings')}`;
  document.documentElement.lang = spoken;
  document.documentElement.dir = direction(spoken);
  document.documentElement.dataset['rnDir'] = direction(spoken);
  document.documentElement.classList.toggle('popup', location.search === '?popup');
  const top = h(
    'header',
    { class: 'top' },
    h('h1', { class: 'brand' }, eye(2, 32), 'RoNoscez'),
    h('nav', { 'aria-label': t('settings') }, links),
    search,
  );
  fill(root, top, main, said);
  await draw();
  const drawn = performance.now();
  void behind?.then((section) => {
    // Not when somebody is at something already. After a moment they may be reading, with no other sign of it.
    const busy = performance.now() - drawn > SOON || document.body.scrollTop > 0;
    if (!section || busy || location.hash || query || main.contains(document.activeElement)) return;
    history.replaceState(null, '', `#${section}`);
    void draw();
  });
  /** The menu gets a line of its own when it does not fit next to the search, and the page starts below that. */
  const adjust = () => {
    const { classList, style } = document.body;
    classList.remove('crowded');
    style.removeProperty('--top');
    classList.toggle('crowded', links[0]?.offsetTop !== links.at(-1)?.offsetTop);
    const { offsetHeight } = top;
    if (offsetHeight > 0) style.setProperty('--top', `${offsetHeight}px`);
  };
  adjust();
  addEventListener('resize', adjust);
  // Until its letters are loaded, the menu can have another width.
  void document.fonts?.ready.then(adjust);
  // The keyboard goes on where it was before the page started over.
  if (sessionStorage.getItem(CHOSE)) languages.querySelector('select')?.focus();
  sessionStorage.removeItem(CHOSE);
  const done = sessionStorage.getItem(SAY);
  sessionStorage.removeItem(SAY);
  if (isDone(done)) toast(DONE[done](), 'check');
  if (location.search === '?welcome') welcome(settings, draw);
}
