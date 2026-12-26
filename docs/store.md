# The page in the stores

Everything that the stores ask for, ready to be copied. Every sentence here has to
be true for the code. When something changes, change it here first.

## A new version

Upload `dist/ronoscez-chrome-store.zip` under _Package_, then look at _Store listing_ (the description below) and
_Privacy_ (what data is used, below), and send it for review. Whoever has RoNoscez from there gets it by itself.

## Name and texts

**Name:** RoNoscez

**Short description** (from the package, 108 of 132 characters):

> Server list, badge dates, price history, quick search and more on roblox.com. Not
> made or approved by Roblox.

**Description:**

> RoNoscez adds to the pages of roblox.com what they leave out. It uses the page as
> it is, so there is no second window to learn.
>
> Experiences and servers
> • A server list with ping and free places, and one press to join
> • Badges by how rare they are, with the day you won them, also next to those of a friend
> • What all passes cost together, products, places and friends who played
> • Private servers: for which experience, until when, and what they cost
>
> Finding things
> • Quick search on every page with Ctrl+K
> • Filter and sort the charts and searches by genre, players, rating and how new they are
> • Pin experiences to Home, in folders, and arrange its rows
> • Hide experiences, everything of a creator, or all with a word in their name
> • Hide ads and sponsored items, if you want to. It is off at first
>
> Marketplace and Robux
> • Price history, owners and details of items, and a watch on their prices
> • Prices in money, in the currency of Roblox where you live or one of 45
> • Search and sort a whole inventory
> • All transactions in one list, and what you spent in all
> • In the avatar editor: search, undo, and up to ten accessories
>
> People and communities
> • Who is online changes by itself, and when friends were last online, as seen by your own browser
> • Favorite friends first, with labels in your own words
> • Friend requests filtered and sorted all together, and a search in your messages
> • Mutual friends, private notes, folders for your communities
>
> Every feature has its own switch. In 31 languages.
>
> Private: there is no server and no tracking. RoNoscez asks only Roblox, with your
> own sign-in, and keeps what it notes in your browser. It never buys, trades,
> sends or unfriends.
>
> RoNoscez is free and its source code is public. It is not made by, connected to
> or approved by Roblox. Roblox is a trademark of Roblox Corporation.

**Category:** Tools (Chrome), Games & Entertainment (Firefox), Entertainment (Edge)

**Language:** English, with 30 more in the package: the stores read them from it. The short
description is translated with the rest (`extensionAbout`), the long one is not yet.

**Search terms** (Edge, at most seven): server list, badges, price history,
inventory, quick search, last online, experiences

| Address        | Where                                                     |
| -------------- | --------------------------------------------------------- |
| Homepage       | https://github.com/VoxDroid/RoNoscez                      |
| Support        | https://github.com/VoxDroid/RoNoscez/issues               |
| Privacy policy | https://github.com/VoxDroid/RoNoscez/blob/main/PRIVACY.md |

## Pictures

They are in [`store`](../store), without the names or pictures of anybody else, on
pages that are made up. `node scripts/promo.ts` and `node scripts/store.ts` draw
them again.

| File                       | Size       | For                               |
| -------------------------- | ---------- | --------------------------------- |
| `assets/icons/128.png`     | 128 x 128  | the icon                          |
| `store/1-experience.png` … | 1280 x 800 | screenshots, in this order        |
| `store/promo-small.png`    | 440 x 280  | Chrome and Edge, small promo tile |
| `store/promo-wide.png`     | 1400 x 560 | Chrome and Edge, large promo tile |

## Questions of the Chrome store

**Single purpose:** RoNoscez adds information and tools to the pages of
www.roblox.com, such as a server list, badge dates, price history and search.

**Why each permission:**

- `storage`: Keeps your settings, pins, notes, folders, labels, watched prices, hidden words and creators, recently viewed
  items and joined servers, when friends were last online, the friends list if you turn on
  _Friend changes_, and spending if you ask for it. All of it in this browser.
- `alarms`: A timer of two minutes for the option _Also look while Roblox is
  closed_. It is off until somebody turns it on.
- `www.roblox.com` (content scripts): The features are added to these pages. They
  ask Roblox's own services for data, with the sign-in of the person.
- `friends.roblox.com` (optional): Asked for only when somebody turns on _Also look
  while Roblox is closed_, to see which friends are online. Given back when it is
  turned off.

**Remote code:** No. All code is in the package.

**What data is used.** The store counts what an extension handles, also when it
never leaves the browser. So tick:

- Personally identifiable information: names and numbers of Roblox accounts
- Authentication information: the request token that Roblox puts in its pages, sent
  back to Roblox only
- Financial and payment information: the balance and transactions in Robux
- Web history: items and servers on Roblox that were opened
- Personal communications: your messages on Roblox while you search them (since 0.3.0). They are not saved
- Website content: what is on pages of Roblox, and notes

Then tick all three statements: it is not sold, not used for anything else, and not
used to judge credit.

## Notes for reviewers

> Most features work signed out: open www.roblox.com/charts, any experience, or an
> item in the Marketplace. The others need a Roblox account; any account works.
>
> The code is minified with esbuild and not obfuscated. The source is at
> https://github.com/VoxDroid/RoNoscez.
>
> bridge.js runs in the page itself. It calls Roblox's game launcher when somebody
> presses Join. On the avatar editor (/my/avatar) it wraps Object.defineProperty to
> reach one function of the editor, so that up to ten accessories can stay on, and
> passes presses on to functions of the editor. Roblox's editor saves; the
> extension sends nothing that changes the account.
>
> The element of the type "speculationrules" is data: it asks the browser to fetch
> pages of www.roblox.com ahead.

## Firefox

Not uploaded or signed yet. When it is:

- The add-on asks for no data collection (`data_collection_permissions: none`),
  because everything goes to Roblox, whose page the person is on, and nothing to
  anybody else. Say so in the notes. If the reviewers see it differently, declare
  `personallyIdentifyingInfo`, `searchTerms` and `websiteContent`.
- It does not run in private windows, because Mozilla does not let add-ons save
  anything from there.
- They ask for the source of minified code. Make the file with
  `git archive -o ronoscez-source.zip HEAD`, never from the folder, and write: "Node
  24. `npx pnpm@10.30.1 install --frozen-lockfile`, then `npx pnpm@10.30.1 run
  package`. The result is in dist/firefox."
