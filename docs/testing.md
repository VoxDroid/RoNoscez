# Testing

| Command              | What it does                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check`         | Style and types, both as strict as they go                                                                                               |
| `pnpm test`          | Unit tests                                                                                                                               |
| `pnpm test:coverage` | The same, and fails below 100% of statements, branches, functions, lines or regions                                                      |
| `pnpm test:mutation` | Changes the code of `src/core` and `src/api` in many small ways and checks that a test notices. Takes about 20 minutes; fails below 90%. |
| `pnpm test:browser`  | The built extension in Chromium, on made-up pages with made-up answers, and the website                                                  |
| `pnpm test:live`     | The built extension in Chromium on the real roblox.com, signed out                                                                       |
| `pnpm test:firefox`  | The Firefox build in a real Firefox on roblox.com                                                                                        |
| `pnpm lint:package`  | The checks of the Firefox store                                                                                                          |
| `pnpm size`          | Size limits, after a build                                                                                                               |
| `pnpm bench`         | What the extension costs on real pages                                                                                                   |

Before the browser tests, run `pnpm exec playwright install chromium` once. Set
`RN_CHROMIUM` to use another Chromium, and `RN_FIREFOX` (or pass a path) for
Firefox.

## Kinds of coverage

- **Statements, branches, functions, lines:** as reported by V8 through Vitest.
- **Regions:** every stretch of code that V8 counts separately, for example one
  side of `??` or the rest of a line after an early return. Vitest has no such
  number, so [`tests/coverage`](../tests/coverage) reads it from V8 directly.

Coverage says that code ran, not that a test would notice a mistake. That is what
the mutation tests are for.

## Which test goes where

- **`tests/unit`** follows the folders of `src`. Features run with the real
  runtime, watcher and API code; only the network and the browser's storage are
  replaced (`tests/support`). Code that reads outside data also gets random input
  from fast-check.
- **`tests/e2e`** is for what needs a real browser: CSS rules, focus, dialogs,
  storage between tabs, what a script in the page can reach, and accessibility
  (axe, WCAG 2.2 AA, light and dark).
- **`live.spec.ts`** is an alarm for changes by Roblox. It is not part of the
  automatic checks, because it can fail without anyone changing this project.

## Not covered by automatic tests

Only Chromium and Firefox are tested. Edge, Brave and Opera are built on Chromium
and should behave the same, but nobody has checked.

Features that need an account are tested with made-up pages and answers, built
from the public code of the site and from other extensions. There is no test with
a real account, and joining a server is tested up to the call of Roblox's
launcher. Check these by hand before a release; there is a list in
[releasing](releasing.md#by-hand-signed-in).
