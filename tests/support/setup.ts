import { afterEach, beforeEach, vi } from 'vitest';
import { fakeChrome } from './chrome.ts';
import { stopFeatures } from './feature.ts';

/** Fires by hand: `FakeIntersections.show(element)`. */
export class FakeIntersections {
  static all = new Set<FakeIntersections>();
  /** Set to false to test what waits for an element to be on screen. */
  static visible = true;
  targets = new Set<Element>();
  callback: IntersectionObserverCallback;

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
  }
  observe(element: Element): void {
    this.targets.add(element);
    FakeIntersections.all.add(this);
    if (FakeIntersections.visible) queueMicrotask(() => this.report(element, true));
  }
  disconnect(): void {
    this.targets.clear();
    FakeIntersections.all.delete(this);
  }
  report(element: Element, isIntersecting: boolean): void {
    if (!this.targets.has(element)) return;
    this.callback([{ target: element, isIntersecting } as IntersectionObserverEntry], this as never);
  }
  static show(element: Element, isIntersecting = true): void {
    for (const observer of [...FakeIntersections.all]) observer.report(element, isIntersecting);
  }
}

// Events that a test sends stand for what a person does. A test can take this away again.
beforeEach(() => {
  Object.defineProperty(Event.prototype, 'isTrusted', { value: true, configurable: true, writable: true });
  vi.stubGlobal('chrome', fakeChrome());
  vi.stubGlobal('IntersectionObserver', FakeIntersections);
  // The made-up browser lays nothing out. Without a scroll bar, the page is as wide as the window.
  Object.defineProperty(document.documentElement, 'clientWidth', { get: () => innerWidth, configurable: true });
  FakeIntersections.visible = true;
  // Nothing moves in the made-up browser.
  Element.prototype.getAnimations = () => [];
  HTMLElement.prototype.showPopover = () => undefined;
  document.documentElement.innerHTML = '<head></head><body class="rbx-body light-theme"></body>';
  history.replaceState(null, '', 'https://www.roblox.com/home');
});

afterEach(() => {
  stopFeatures();
  vi.useRealTimers();
  FakeIntersections.all.clear();
});
