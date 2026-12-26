import { createApi } from './api/index.ts';
import { currentUser } from './api/users.ts';
import { Http } from './core/http.ts';
import { t } from './core/i18n.ts';
import { direction } from './core/language.ts';
import { markRoot } from './core/root.ts';
import { matchPage, onNavigate } from './core/router.ts';
import { Runtime } from './core/runtime.ts';
import { Settings } from './core/settings.ts';
import { ASK_PAGE } from './core/settings-page.ts';
import { askAccount, forPage, fromPage, speakIn } from './core/speech.ts';
import { createVault } from './core/vault.ts';
import { Watcher } from './core/watch.ts';
import { betweenPages } from './features/appearance/marks.ts';
import { features } from './features/index.ts';
import { toast } from './ui/overlays.ts';

/** When everything that is on a page from the start is there. */
const SETTLED = 8000;

/**
 * An extension from another folder is another one to the browser, with data of
 * its own. Whoever unpacks a new version somewhere else has two of them, sees
 * everything twice, and loses the data by removing the wrong one.
 */
function warnOfTwo(signal: AbortSignal): void {
  const look = () => {
    const titles = [...document.querySelectorAll('.rn-panel > header > [id^="rn-"]')].map(({ id }) => id);
    if (new Set(titles).size < titles.length) toast(t('twice'), 'warning');
  };
  const waiting = setTimeout(look, SETTLED);
  signal.addEventListener('abort', () => clearTimeout(waiting));
}

/** What says on a page who is signed in: on older pages, on newer ones, and in the header of all of them. */
const SIGNED_IN = 'meta[name="user-data"], html[data-user], #header .age-bracket-label a';

/**
 * Ends everything that was started. What streamer mode covers stays covered, though: nobody chose this moment to show
 * it, as after an update of the extension, or before another language is there.
 */
function end(life: AbortController): void {
  const root = document.documentElement;
  const covered = root.getAttribute('data-rn-streamer');
  life.abort();
  if (covered !== null) root.setAttribute('data-rn-streamer', covered);
}

async function start(): Promise<void> {
  const life = new AbortController();
  const { signal } = life;
  const { local } = chrome.storage;
  betweenPages(signal);
  let failed: () => void;
  const vault = createVault(local, { failed: () => failed(), incognito: chrome.extension?.inIncognitoContext === true });
  const language = await forPage(vault);
  const mine = direction(await speakIn(language, fromPage(local)));
  // Only where there is something to turn around: most pages read from left to right, and so do most texts.
  const turned = () => (mine === 'rtl' || direction(document.documentElement.lang) === 'rtl' ? mine : null);
  markRoot('data-rn-dir', turned, signal);
  // Looked up now, because after an update of the extension this is no longer possible.
  const [notSaved, updated, copyFirst] = [t('notSaved'), t('orphaned'), t('orphanedNote')];
  const unsaved = () => document.querySelector('.rn-unsaved') !== null;
  /**
   * After an update, or when it is turned off, the script in an open page goes
   * on without its extension: it can save and look up nothing any more. Then it
   * says so, tidies up after itself and leaves. What somebody wrote and could
   * not be saved is nowhere else, so as long as there is any, everything stays.
   */
  let told = false;
  const orphaned = () => {
    if (chrome.runtime?.id) return false;
    const words = unsaved();
    if (words) toast(copyFirst, 'warning');
    else if (!told) toast(updated, 'refresh');
    told = true;
    if (!words && !document.activeElement?.closest('.rn')) end(life);
    return true;
  };
  failed = () => {
    if (!orphaned()) toast(notSaved, 'warning');
  };
  const http = new Http({
    fetch: (...request) => fetch(...request),
    now: Date.now,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    token: () => document.querySelector('meta[name="csrf-token"]')?.getAttribute('data-token') ?? null,
  });
  const api = createApi(http);
  const watcher = new Watcher();
  const settings = await new Settings(vault.settings).load();
  // Left covered by the start before this one. Turned off since then, nothing else would take that away.
  if (!settings.on('streamerMode')) document.documentElement.removeAttribute('data-rn-streamer');
  const runtime = new Runtime({
    api,
    vault,
    watcher,
    features,
    settings,
    report: (id, error) => console.warn(`[RoNoscez] ${id} stopped:`, error),
  });
  runtime.start(matchPage(location.href), signal);
  warnOfTwo(signal);
  onNavigate(() => {
    if (!orphaned()) runtime.go(matchPage(location.href));
  }, signal);
  document.addEventListener('visibilitychange', orphaned, { signal });

  /** Another language is for everything that is on the page already, so all of it starts over. */
  const changed = async () => {
    const next = await forPage(vault);
    if (next === language || unsaved() || signal.aborted) return;
    end(life);
    await start();
  };
  for (const cell of [vault.language, vault.account]) cell.onChange(() => void changed(), signal);
  // It can have changed once more while the texts were on their way, when nobody listened yet.
  void changed();
  await watcher.first(SIGNED_IN, signal);
  const me = currentUser();
  // Without an answer it stays as it is, and the next page asks again.
  if (me) await askAccount(vault, me, () => api.users.language(signal)).catch(() => undefined);
}

chrome.runtime.onMessage.addListener((message, _sender, answer) => {
  if (message === ASK_PAGE) answer(matchPage(location.href).kind);
});

void start();
