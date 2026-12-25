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
  const life = new AbortController();
  const { signal } = life;
  betweenPages(signal);
  // Looked up now, because after an update of the extension this is no longer possible.
  const [notSaved, updated, copyFirst] = [t('notSaved'), t('orphaned'), t('orphanedNote')];
  /**
   * After an update, or when it is turned off, the script in an open page goes
   * on without its extension: it can save and look up nothing any more. Then it
   * says so, tidies up after itself and leaves. What somebody wrote and could
   * not be saved is nowhere else, so as long as there is any, everything stays.
   */
  let told = false;
  const orphaned = () => {
    if (chrome.runtime?.id) return false;
    const words = document.querySelector('.rn-unsaved') !== null;
    if (words) toast(copyFirst, 'warning');
    else if (!told) toast(updated, 'refresh');
    told = true;
    if (!words && !document.activeElement?.closest('.rn')) life.abort();
    return true;
  };
  const vault = createVault(chrome.storage.local, {
    failed: () => {
      if (!orphaned()) toast(notSaved, 'warning');
    },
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
  onNavigate(() => {
    if (!orphaned()) runtime.go(matchPage(location.href));
  }, signal);
  document.addEventListener('visibilitychange', orphaned, { signal });
}

void start();
