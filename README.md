<p align="center"><img src="assets/icons/mark.svg" width="128" height="128" alt=""></p>
<h1 align="center">RoNoscez</h1>
<p align="center">What the Roblox website leaves out. Fast, private, and it looks like it was always there.</p>
<p align="center"><a href="https://github.com/VoxDroid/RoNoscez/actions/workflows/check.yml"><img src="https://github.com/VoxDroid/RoNoscez/actions/workflows/check.yml/badge.svg" alt="Whether all checks pass"></a></p>

![An experience on Roblox, with a panel of numbers and a list of badges by RoNoscez](docs/images/experience.webp)

RoNoscez is a browser extension for Chrome, Edge, Brave, Opera and Firefox. It
adds a better server list, badge dates, price history, quick search and
[more](docs/features.md) to roblox.com.

- **Private.** No server, no account, no tracking. It talks to Roblox and nobody
  else. When you install it, it may save things in your browser, set a timer and
  add to www.roblox.com, and nothing more.
- **Safe for your account.** It only reads. The one thing that you can change with
  it is what your avatar wears, and Roblox's own editor saves that. It cannot buy,
  trade, send or unfriend.
- **Fast.** About 310 kB on a page (104 kB compressed) and no framework. The only things it repeats
  are small questions: every two minutes which friends are online, every 30 seconds where
  the friends on your screen are, and every minute how many people play the experience
  you are looking at.
- **Native.** It uses Roblox's own colors, sizes and wording, in light and dark.
- **In your language.** It speaks the one your Roblox account is set to, out of 31.
- **Free.** All of it, with public code.

## What it adds

|                                                                                                                |                                                                         |
| -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| ![Server list](docs/images/servers.webp)                                                                       | ![Price history of a limited item](docs/images/history.webp)            |
| **Better server list.** The closest servers first, with ping and free places. Go back to a server you were in. | **Price history.** Whether today's price is a good one, before you buy. |
| ![Quick search](docs/images/search.webp)                                                                       | ![Collectibles of a profile](docs/images/collectibles.webp)             |
| **Quick search.** Press <kbd>Ctrl</kbd>+<kbd>K</kbd> anywhere.                                                 | **Collectibles.** What a collection is worth, item by item.             |

Also:

- **Friends:** favorites that come first on Home, labels in your own words, when they were last online, what they are playing right now, who
  played an experience or owns an item, mutual friends, and how old the account
  behind a friend request is.
- **Avatar and items:** up to ten accessories at once, saved outfits and what they
  cost, a search for inventories and the avatar editor, owners of limited items.
- **Trades and Robux:** all your trades and who got more, every transaction in one
  list that you can save, and everything you ever spent, by year and by experience.
- **Prices:** follow an item and see when it gets cheaper, when it was last on sale and
  for how much, what you have left after buying, and prices in real money.
- **Charts:** search and filter over 900 experiences at once, by genre, players,
  rating and how new they are.
- **Experiences:** badges by rarity with the date you won them, next to those of a
  friend, what all passes cost, places that the page does not show, the next event and the
  ones before, and what was updated of what you play.
- **The site itself:** pages that open sooner and fade into each other, arrange Home
  and the menu, hide the parts you never use, folders for communities and pins, private
  notes and streamer mode.

Every feature has its own switch. [The complete list](docs/features.md).

![Settings](docs/images/settings.webp)

## Install

**[Get it from the Chrome Web Store](https://chromewebstore.google.com/detail/ronoscez/eloepbmkfogjmdanobjcnennllllegmi)**,
for Chrome, Edge, Brave and Opera. It updates by itself, and everything you saved stays. The newest version can take a few
days to get there.

### By hand

For Firefox, or to have a version before the store does: take `ronoscez-chrome.zip` or
`ronoscez-firefox.zip` from the
[latest release](https://github.com/VoxDroid/RoNoscez/releases/latest) and unpack it. Or build
it yourself, with [Node.js](https://nodejs.org) 22.18 or later:

```sh
git clone https://github.com/VoxDroid/RoNoscez.git
cd RoNoscez
npx pnpm@10.30.1 install
npx pnpm@10.30.1 build
```

- **Chrome, Edge, Brave, Opera** (built on Chromium 123 or later): open `chrome://extensions`, turn
  on _Developer mode_, choose _Load unpacked_ and select the unpacked folder, or `dist/chrome`.
- **Firefox** (147 or later): open `about:debugging#/runtime/this-firefox`, choose
  _Load Temporary Add-on_ and select `manifest.json` in the unpacked folder, or in
  `dist/firefox`. Firefox removes
  it when it closes.

For a new version, put its files in the place of the old ones and press the reload
arrow of RoNoscez on that same page. Restarting the browser is not enough. Your settings and
your data stay. Do not remove RoNoscez first, because that deletes them.

**From 0.1.0 or 0.2.0 of GitHub to 0.3.0, once:** open the settings of RoNoscez _before_ you replace the files, go to
_Your data_ and press _Save a file_. After the update, press _Load a file_ there. The old RoNoscez stays in the list of
extensions, turned off, and can be removed then. Since 0.3.0, RoNoscez has the same ID
as in the Chrome Web Store, and to your browser that is another extension. From then on, nothing has to be saved for an update.

Turn off other Roblox extensions that change the same pages, or you may see
things twice.

## How it compares

[A comparison with ten other extensions](docs/comparison.md), including what they
can do and RoNoscez cannot, and why there is no server region.

## Good to know

- RoNoscez is not made by, connected to or approved by Roblox. Roblox has
  [rules for extensions](docs/comparison.md#robloxs-rules); please read them.
- Fake Roblox extensions
  [steal accounts](https://research.checkpoint.com/2026/hidden-infostealers-in-browser-extensions-a-youtube-campaign-targeting-roblox-players/).
  Never install one from a video or a chat, and never give anyone your cookie.

## Documentation

| For everyone                     | For developers                                                          |
| -------------------------------- | ----------------------------------------------------------------------- |
| [Features](docs/features.md)     | [Contributing](CONTRIBUTING.md)                                         |
| [Comparison](docs/comparison.md) | [Architecture](docs/architecture.md) and [decisions](docs/decisions.md) |
| [Privacy](PRIVACY.md)            | [Testing](docs/testing.md) and [releasing](docs/releasing.md)           |
| [Security](SECURITY.md)          | [Design](docs/design.md)                                                |
| [Changelog](CHANGELOG.md)        | [Roblox services](docs/roblox-services.md)                              |

## License

[GPL-3.0-or-later](LICENSE). Roblox is a trademark of Roblox Corporation.
