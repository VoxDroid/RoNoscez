/** How often a mark is put back within a second. If somebody else insists on another one, the page must not freeze over it. */
const INSISTS = 20;

/**
 * Marks <html> with an attribute that the style sheet looks at. Roblox can
 * build its page anew, and then takes away whatever it did not put there.
 */
export function markRoot(attribute: string, value: () => string | null, signal: AbortSignal): () => void {
  const root = document.documentElement;
  let times = 0;
  const set = () => {
    if (signal.aborted) return;
    const wanted = value();
    if (root.getAttribute(attribute) === wanted || times === INSISTS) return;
    if (times++ === 0)
      setTimeout(() => {
        times = 0;
        set();
      }, 1000);
    if (wanted === null) root.removeAttribute(attribute);
    else root.setAttribute(attribute, wanted);
  };
  const watch = new MutationObserver(set);
  watch.observe(root, { attributes: true, attributeFilter: [attribute] });
  signal.addEventListener('abort', () => {
    watch.disconnect();
    root.removeAttribute(attribute);
  });
  set();
  return set;
}
