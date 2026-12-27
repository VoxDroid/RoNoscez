<p align="center">
  <a href="https://chromewebstore.google.com/detail/ronoscez/eloepbmkfogjmdanobjcnennllllegmi"><img src="docs/images/banner.png" alt="RoNoscez: what the Roblox website leaves out, such as the ping of a server, the day you won a badge, and what a price is in money"></a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/ronoscez/eloepbmkfogjmdanobjcnennllllegmi"><img src="https://img.shields.io/chrome-web-store/v/eloepbmkfogjmdanobjcnennllllegmi?label=Chrome%20Web%20Store&color=4A2BDF&labelColor=170B45" alt="Version in the Chrome Web Store"></a>
  <a href="https://github.com/VoxDroid/RoNoscez/releases/latest"><img src="https://img.shields.io/github/v/release/VoxDroid/RoNoscez?label=Latest%20release&color=4A2BDF&labelColor=170B45" alt="Latest release"></a>
  <a href="https://github.com/VoxDroid/RoNoscez/actions/workflows/check.yml"><img src="https://github.com/VoxDroid/RoNoscez/actions/workflows/check.yml/badge.svg" alt="Whether all checks pass"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-4A2BDF?labelColor=170B45" alt="License: GPL-3.0"></a>
</p>

<p align="center">
  <a href="https://voxdroid.github.io/RoNoscez/">Website</a> ·
  <a href="#install">Install</a> ·
  <a href="docs/features.md">All 77 features</a> ·
  <a href="docs/comparison.md">Compared with others</a> ·
  <a href="PRIVACY.md">Privacy</a> ·
  <a href="CHANGELOG.md">What is new</a>
</p>

RoNoscez is a free browser extension for Chrome, Edge, Brave, Opera and Firefox. It adds what is missing on
roblox.com: a better server list, the day you won a badge, whether a price is a good one, and much more. All of it stands
where you would look for it, in Roblox's own style, as if it had always been there.

![An experience on Roblox, with a panel of numbers and a list of badges by RoNoscez](docs/images/experience.webp)

## Why this one

- **Private.** No server, no account, no tracking. It talks to Roblox and nobody
  else. When you install it, it may save things in your browser, set a timer and
  add to www.roblox.com, and nothing more.
- **Safe for your account.** It only reads. The one thing that you can change with
  it is what your avatar wears, and Roblox's own editor saves that. It never buys,
  trades, sends or unfriends.
- **Fast.** On the page of an experience and on a profile, the browser has no more work than without it.
  [Measured](docs/comparison.md#speed), also where it does cost something.
- **Native.** It uses Roblox's own colors, sizes and wording, in light and dark.
- **In your language.** It speaks the one your Roblox account is set to, out of 31.
- **Yours.** Every feature has its own switch. All of it is free, with public code.

## What it adds

|                                                                                                                |                                                                         |
| -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| ![Server list](docs/images/servers.webp)                                                                       | ![Price history of a limited item](docs/images/history.webp)            |
| **Better server list.** The closest servers first, with ping and free places. Go back to a server you were in. | **Price history.** Whether today's price is a good one, before you buy. |
| ![Quick search](docs/images/search.webp)                                                                       | ![Collectibles of a profile](docs/images/collectibles.webp)             |
| **Quick search.** Press <kbd>Ctrl</kbd>+<kbd>K</kbd> anywhere: experiences, items, people, friends, pages.     | **Collectibles.** What a collection is worth, item by item.             |

**Playing**

- Badges by rarity, with the day you won them, next to those of a friend
- What all passes cost, what is sold inside, the next event, and places that the page does not show
- Over 900 experiences of Charts at once, by genre, players, rating and how new they are, and the same for searches
- What was updated of what you play, and which experience your friends are in right now
- Private servers: for which experience, until when, and what they cost a month

**Friends**

- Who is online changes by itself, and when everybody else was last there
- Favorites first on Home, and labels in your own words
- Friend requests filtered and sorted all together, with how old each account is and whom you both know
- A search in your messages, and a filter for the bell

**Items and Robux**

- Prices in money, in the currency that Roblox uses where you live, or in one of 45
- Follow an item, and see when it gets cheaper or comes back
- Every transaction in one list that you can save, and everything you ever spent, by year and by experience
- All your trades, and who got more
- Search and sort a whole inventory, and wear up to ten accessories at once

**The site itself**

- Hide experiences, everything of a creator, or all with a word in their name
- Arrange Home and the menu, pin experiences in folders, and leave out the parts of pages you never use
- Hide ads, if you accept that [Roblox's rules](docs/comparison.md#robloxs-rules) do not allow it. Off at first
- Pages that open sooner and fade into each other, private notes, and a mode for streamers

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

**From 0.1.0 or 0.2.0 of GitHub to 0.3.0 or later, once:** open the settings of RoNoscez _before_ you replace the files, go to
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

## Help and support

- Something does not work, or a translation reads badly? [Tell us](https://github.com/VoxDroid/RoNoscez/issues). Say which
  page it was, and leave out anything private.
- A hole in the security? Please [report it privately](SECURITY.md).
- You like it? A star helps others to find it, and so does a review in the store. The _Sponsor_ button at the top of this
  page leads to ways to support the work.

## Documentation

[A guide to all of it](docs/README.md).

| For everyone                     | For developers                                                          |
| -------------------------------- | ----------------------------------------------------------------------- |
| [Features](docs/features.md)     | [Contributing](CONTRIBUTING.md)                                         |
| [Comparison](docs/comparison.md) | [Architecture](docs/architecture.md) and [decisions](docs/decisions.md) |
| [Privacy](PRIVACY.md)            | [Testing](docs/testing.md) and [releasing](docs/releasing.md)           |
| [Security](SECURITY.md)          | [Design](docs/design.md)                                                |
| [Changelog](CHANGELOG.md)        | [Roblox services](docs/roblox-services.md)                              |

## License

[GPL-3.0-or-later](LICENSE). Roblox is a trademark of Roblox Corporation.
