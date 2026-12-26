/**
 * Element building without a framework and without innerHTML. Text always goes
 * in as text nodes, so a user name such as "<img onerror=…>" stays a name.
 */
export type Child = Node | string | number | false | null | undefined | readonly Child[];

type Listener = (event: never) => void;

export interface Props {
  class?: string | false;
  /** Extra attributes. `true` sets an empty attribute; false and null leave it out. */
  [attribute: string]: string | number | boolean | null | undefined | Listener;
}

const SVG = 'http://www.w3.org/2000/svg';

export function append(parent: Node, child: Child): void {
  if (child === null || child === undefined || child === false) return;
  if (isList(child)) {
    for (const entry of child) append(parent, entry);
    return;
  }
  parent.appendChild(typeof child === 'object' ? child : document.createTextNode(String(child)));
}

function isList(child: Child): child is readonly Child[] {
  return Array.isArray(child);
}

function apply(element: Element, props: Props): void {
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (typeof value === 'function') {
      // Scripts in the page can press our buttons too. Only what a person does counts.
      const listener = value as unknown as (event: Event) => void;
      element.addEventListener(key.slice(2).toLowerCase(), (event) => {
        if (event.isTrusted) listener.call(element, event);
      });
    } else if (/^(href|src)$/.test(key)) {
      element.setAttribute(key, safeUrl(String(value)));
    } else {
      element.setAttribute(key, value === true ? '' : String(value));
    }
  }
}

/** Only links that a page may safely follow. Anything else becomes "#". */
export function safeUrl(value: string): string {
  // A browser reads "/\" like "//", and skips tabs and line ends.
  return /^(https:\/\/|\/(?![/\\\s])|#)/.test(value) ? value : '#';
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  apply(element, props);
  append(element, children);
  return element;
}

export function svg(tag: string, props: Props = {}, ...children: Child[]): SVGElement {
  const element = document.createElementNS(SVG, tag) as SVGElement;
  apply(element, props);
  append(element, children);
  return element;
}

/** Replaces everything inside an element in one step. */
export function fill(element: Element, ...children: Child[]): void {
  const fragment = document.createDocumentFragment();
  append(fragment, children);
  element.replaceChildren(fragment);
}

/** Puts these in, in this order. What can stay where it is does, and keeps its focus. */
export function keepIn(into: Element, wanted: readonly Element[]): void {
  const staying = new Set(wanted);
  for (const child of [...into.children]) if (!staying.has(child)) child.remove();
  wanted.forEach((element, index) => {
    if (into.children[index] !== element) into.insertBefore(element, into.children[index] ?? null);
  });
}

/** The arrow keys as a step to the next (1) or the one before (-1), which depends on the way that people read. */
export function sideways({ key, currentTarget }: KeyboardEvent): number {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[key] ?? 0;
  return getComputedStyle(currentTarget as Element).direction === 'rtl' ? -step : step;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea';

function focusFirst(candidates: Iterable<HTMLElement>): void {
  for (const next of candidates) {
    if (next.tabIndex < 0) continue;
    next.focus();
    // What cannot be seen does not take it.
    if (document.activeElement === next) return;
  }
}

const beside = (element: Element, side: number) =>
  [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (other) => element.compareDocumentPosition(other) & side && !element.contains(other) && !other.contains(element),
  );

/** Moves the focus to the next thing that can have it, for when the one that has it goes away. */
export const focusAfter = (element: Element): void => focusFirst(beside(element, Node.DOCUMENT_POSITION_FOLLOWING));

export const focusBefore = (element: Element): void => focusFirst(beside(element, Node.DOCUMENT_POSITION_PRECEDING).reverse());
