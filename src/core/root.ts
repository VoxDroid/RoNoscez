/**
 * Marks <html> with an attribute that the style sheet looks at. Roblox can
 * build its page anew, and then takes away whatever it did not put there.
 */
export function markRoot(attribute: string, value: () => string | null, signal: AbortSignal): () => void {
  const root = document.documentElement;
  const set = () => {
    if (signal.aborted) return;
    const wanted = value();
    if (root.getAttribute(attribute) === wanted) return;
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
