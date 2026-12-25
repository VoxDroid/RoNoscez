import { createApi } from './api/index.ts';
import { Http } from './core/http.ts';
import { t } from './core/i18n.ts';
import { matchPage, onNavigate } from './core/router.ts';
import { Runtime } from './core/runtime.ts';
import { Settings } from './core/settings.ts';
import { createVault } from './core/vault.ts';
import { Watcher } from './core/watch.ts';
import { betweenPages } from './features/appearance/marks.ts';
import { features } from './features/index.ts';
import { toast } from './ui/overlays.ts';

async function start(): Promise<void> {
  const { signal } = new AbortController();
  betweenPages(signal);
  // Looked up now, because after an update of the extension this is no longer possible.
  const notSaved = t('notSaved');
  const vault = createVault(chrome.storage.local, {
    failed: () => toast(notSaved, 'warning'),
    incognito: chrome.extension?.inIncognitoContext === true,
  });
  const http = new Http({
    fetch: (...request) => fetch(...request),
    now: Date.now,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    token: () => document.querySelector('meta[name="csrf-token"]')?.getAttribute('data-token') ?? null,
  });
  const runtime = new Runtime({
    api: createApi(http),
    vault,
    watcher: new Watcher(),
    features,
    settings: await new Settings(vault.settings).load(),
    report: (id, error) => console.warn(`[RoNoscez] ${id} stopped:`, error),
  });
  runtime.start(matchPage(location.href), signal);
  onNavigate(() => runtime.go(matchPage(location.href)), signal);
}

void start();
