# Architecture

RoNoscez is TypeScript without a framework and without runtime dependencies. A
page of Roblox loads one script, one stylesheet and a bridge of about 4 kB.

```mermaid
flowchart LR
  subgraph page["Roblox page"]
    dom["DOM"]
    bridge["bridge.js<br/>(in the page itself)"]
  end
  subgraph content["content.js (isolated)"]
    router["router"] --> runtime["runtime"]
    settings["settings"] --> runtime
    runtime --> features["77 features"]
    features --> ui["ui kit"]
    features --> api["api"] --> http["http"]
    features --> watcher["watcher"]
    features --> vault["vault"]
    settings --> vault
  end
  watcher <--> dom
  ui --> dom
  features -- "join, where friends are" --> bridge
  http --> roblox[("*.roblox.com")]
  vault --> storage[("extension storage")]
  background["background.js<br/>timer, only if turned on"] --> storage
  background -.-> roblox
  options["options.html<br/>settings page and popup"] --> storage
```

## Folders

| Folder           | What is in it                                                                         |
| ---------------- | ------------------------------------------------------------------------------------- |
| `src/core`       | Routing, runtime, requests, checking of data, storage, the page watcher, DOM helpers  |
| `src/api`        | One file per Roblox service, typed and checked                                        |
| `src/ui`         | Buttons, panels, dialogs, menus, chart, icons                                         |
| `src/features`   | One file per feature, in a folder per section of the settings                         |
| `src/options`    | The settings page, which is also the popup                                            |
| `site`           | The website, which draws its features from the catalog and the sketch of the settings |
| `src/styles`     | Design tokens, styles, and rules that work without script                             |
| `src/catalog.ts` | The list of features: section, pages, default, options                                |
| `locales`        | One file of texts per language                                                        |
| `scripts`        | Build, manifest, artwork, size limits                                                 |
| `tests`          | See [testing](testing.md)                                                             |

## How a page starts

1. `content.js` runs before Roblox has drawn anything. It finds out which
   [language](#languages) to speak, loads the settings and works out from the address which kind of page this is.
2. The [runtime](../src/core/runtime.ts) starts every feature that is on and
   belongs to this page. Each gets a _context_: the services, its options, and an
   `AbortSignal`.
3. The signal ends when you leave the page or turn the feature off. Everything a
   feature did hangs on it: elements, listeners, requests. A feature has no
   cleanup code of its own.
4. A feature that throws is reported in the console and stops. The others do not
   notice.

Roblox changes pages without loading them again. The
[router](../src/core/router.ts) listens to the browser's Navigation API, so
no function of the page has to be replaced for that, and nothing has to look at the
address again and again.

## Staying in the page

Roblox draws parts of its pages again at any time and throws out what it does not
know. The [watcher](../src/core/watch.ts) deals with that for everyone:

- There is **one** `MutationObserver`. It looks only at added elements and
  compares them with one combined selector. It is off when nobody is waiting.
- `follow()` tells whom a card is about, and tells it again when Roblox puts
  somebody else in the same card, which it does on every next page of a list. Use
  it for everything that is said about a person.
- `place()` puts an element in the page, puts it back when Roblox drops it and moves
  it back when something of Roblox gets in between, also when it belongs at the end.
  It gives up after five times, so it can never get into a fight with the page.

## Data from outside

Nothing from Roblox, from storage or from a backup file is trusted.
[`schema.ts`](../src/core/schema.ts) describes what an answer has to look like,
and the types are derived from it. Lists skip entries that do not fit; anything
else that does not fit is an error with a message for the user.

Text reaches the page only as text. There is no `innerHTML` in the source, and
links and pictures are built from checked numbers and addresses.

## Saving

[`vault.ts`](../src/core/vault.ts) has one cell per kind of data. A cell reads,
checks and writes, and everything has a limit. A change locks its cell for all
Roblox tabs (Web Locks), so two tabs that save at the same moment both succeed.
The locks belong to the website, so the page could keep one; after a second a
change goes on without it.

Every note has a cell of its own. Saving one never touches another, and works
without reading first, which a page that is closing has no time for.

## The background script

It opens the settings after installing, and that is all, unless somebody turns on
_Also look while Roblox is closed_. Then a timer runs [`look()`](../src/core/online.ts)
every two minutes, the same function that open pages use. Whoever looks first
writes the time down, and the others skip their turn. The timer exists only while
the feature, its option and the permission are all there; the script checks that
whenever one of them changes.

## Languages

The browser hands an extension its texts in the language of the browser only. Roblox has a
language of its own, so [`speech.ts`](../src/core/speech.ts) decides, in this order:

1. what somebody chose at the bottom of the settings page;
2. the language of the page, from `<html lang>`;
3. on an English page, the language in the settings of the account, if it is one that Roblox
   has no pages in. Roblox is asked once a day, and always on the page where people change it.

If that is the language of the browser, its texts are there already. Otherwise the background
script reads them from the extension, because a page cannot, and leaves them in the storage for
the next page. When the language changes, the content script ends its signal and starts over.

Texts that run from right to left put `data-rn-dir` on `<html>`. Styles name the start and the
end of a line instead of left and right, and `--rn-side` turns around what moves sideways.
What has to be recognised by its title is matched in every language of Roblox's pages, in
[`words.ts`](../src/core/words.ts).

## The bridge

A server can only be joined through a function of the Roblox page. Content
scripts cannot call that, so [`bridge.ts`](../src/bridge.ts) runs inside the page
and passes a place and a server to Roblox's own launcher.

It also tells Roblox's page where friends are now. Roblox draws its cards anew on an
event that its live connection sends, and that does not always come. `bridge.ts` sends
the same event, so the icons, names and menus stay Roblox's own.

On the page of the avatar editor it also starts [`editor.ts`](../src/editor.ts),
which lets Roblox's editor keep up to ten accessories and passes on what you
press in the panel beside it. [Why that is worth an
exception](decisions.md#5-not-replacing-functions-of-the-page). All of it talks to the
rest of RoNoscez through events of the document, and check whatever arrives there.

Styles depend on marks on `<html>`, such as `data-rn-motion`. Roblox sometimes builds
its whole page anew and takes away what it did not put there, so
[`root.ts`](../src/core/root.ts) puts the marks back.

## From page to page

Roblox loads a new page for most links. Its header comes in pieces and its menu
after that, so for a moment a new page is empty. `content.css` asks the browser for
a view transition and gives the header and the menu names of their own: the old
ones stay in sight, and [`marks.ts`](../src/features/appearance/marks.ts) ends that
as soon as the new ones are complete, or after 1.6 seconds. In this time a browser
lets no press through to the page, so a press ends it at once, and one on a link
is passed on. [`ahead.ts`](../src/features/appearance/ahead.ts) tells the browser
which pages it may fetch before they are opened, and never those that do something
when they are, such as signing out.

## Looking like Roblox

Styles use the variables that Roblox defines for its own design. Light, dark and
later themes are followed without code. RoNoscez puts all its styles under
`.rn`, so it does not change anything else on the page. The second value of each
variable is for the settings page, which is outside Roblox.

Contrast is the exception: Roblox's muted text is too pale for small text on a
tinted surface, so it is mixed with a little of the strong text color.
