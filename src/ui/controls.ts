import { type Child, h } from '../core/dom.ts';
import { type IconName, icon } from './icons.ts';

export interface ButtonProps {
  label: string;
  icon?: IconName;
  kind?: 'primary' | 'standard' | 'quiet' | 'bright';
  size?: 'medium' | 'small';
  /** Shows only the icon. The label stays for screen readers and as a hint. */
  iconOnly?: boolean;
  onClick?: (event: MouseEvent) => void;
}

function look({ kind = 'standard', size = 'medium', iconOnly }: ButtonProps): string {
  return `rn-button rn-${kind} rn-${size}${iconOnly ? ' rn-square' : ''}`;
}

function face({ label, icon: name, size, iconOnly }: ButtonProps): Child[] {
  return [name && icon(name, size === 'small' ? 16 : 20), iconOnly ? null : h('span', {}, label)];
}

export function button(props: ButtonProps): HTMLButtonElement {
  return h(
    'button',
    {
      type: 'button',
      class: look(props),
      'aria-label': props.iconOnly && props.label,
      title: props.iconOnly && props.label,
      onClick: props.onClick,
    },
    ...face(props),
  );
}

/**
 * A button that takes something out of a list. What comes next moves to where it was, and must not go with the same
 * double click, nor with a key that is held down.
 */
export function onceButton(props: ButtonProps): HTMLButtonElement {
  const element = button({
    ...props,
    onClick: (event) => {
      if (event.detail < 2) props.onClick?.(event);
    },
  });
  // Only Enter presses again while it is held. Tab and the arrows have to go on.
  element.addEventListener('keydown', (event) => event.repeat && event.key === 'Enter' && event.preventDefault());
  return element;
}

export function linkButton(props: ButtonProps & { href: string }): HTMLAnchorElement {
  return h(
    'a',
    {
      href: props.href,
      class: look(props),
      'aria-label': props.iconOnly && props.label,
      title: props.iconOnly && props.label,
    },
    ...face(props),
  );
}

export interface Choice<V extends string> {
  value: V;
  label: string;
}

export function select<V extends string>(
  label: string,
  choices: readonly Choice<V>[],
  value: V,
  onChange: (value: V) => void,
): HTMLLabelElement {
  const list = h(
    'select',
    { onChange: () => onChange(list.value as V) },
    choices.map((choice) => h('option', { value: choice.value }, choice.label)),
  );
  list.value = value;
  return h('label', { class: 'rn-select' }, h('span', { class: 'rn-hidden' }, label), list, icon('chevron', 16));
}

export function toggle(label: string, on: boolean, onChange: (on: boolean) => void): HTMLButtonElement {
  const control = h('button', {
    type: 'button',
    class: 'rn-toggle',
    role: 'switch',
    'aria-label': label,
    'aria-checked': String(on),
    onClick: () => {
      const next = control.getAttribute('aria-checked') !== 'true';
      control.setAttribute('aria-checked', String(next));
      onChange(next);
    },
  });
  return control;
}

/** A search box that reports what was typed once the typing pauses. */
export function searchBox(label: string, onInput: (text: string) => void, delay = 120): HTMLLabelElement {
  let timer = 0;
  const input = h('input', {
    type: 'search',
    placeholder: label,
    'aria-label': label,
    autocomplete: 'off',
    spellcheck: 'false',
    onInput: () => {
      clearTimeout(timer);
      timer = setTimeout(() => onInput(input.value.trim()), delay) as unknown as number;
    },
  });
  return h('label', { class: 'rn-search' }, icon('search', 16), input);
}
