# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com), and versions
follow [Semantic Versioning](https://semver.org).

## [0.4.0] - 2026-12-27

A version that cleans up. The features were tried in many mixes of settings, on slow and fast pages and in windows of all
sizes, and more than 150 faults are gone.

### Added

- **Join your friend.** Play on a tile of _Friends are playing_ is _Join_ now, and takes you to the server they are on.
- **Seen**: one press empties _New updates_.
- **Keep watching from this price.** When a watched price changed, one press makes the new one the price to compare with.
- **A way back.** _Undo_ after removing a folder, a label, a watched price or anything under _Your data_.
- A label can be given on the profile of a friend, and _All friends_ finds people by their label.
- Pinning while a folder is open offers to put the experience into it.
- _Streamer mode_ has a switch in the menu behind the gear once you have used it, and covers names and notes in the
  settings.
- The window behind the button in the toolbar opens with the settings for the page that you are on.
- A list in which everything is hidden says so.

### Changed

- The search in the settings finds choices and saved data too. Notes under _Your data_ lead to the page that they are about.
- _Charts_ remembers how many results were open and where you were when you come back.
- _Watched prices_ shows one row at first, and rows of tiles end with a full line.
- _All friends_ and _Friend changes_ stand below the title of the friends page.
- All trades says "Your side" and "Their side", because not every trade took place.

### Fixed

- **Parts that stood in the wrong place.** On a slow page, the row with friends and notes could end up above the title of an
  experience. What RoNoscez adds now stays where it belongs, whatever Roblox adds later and whichever answer comes first.
- **Price history no longer hides the list of resellers** and the copies that you own.
- **Details of items**: without _Real money_, the day of the last sale stood crooked next to the price. Prices, amounts in
  money and days are in line now, also very large ones.
- **Pin and Hide** act on the card under the pointer, and save the right name, also from _Favorites_ and private servers. They
  no longer cover small pictures.
- Switching _Hidden experiences_ reaches all lists at once.
- Hidden experiences are gone from _Favorites_ too.
- **Streamer mode** stays on through updates and a change of language, covers names in hints, and leaves readable what is
  not private.
- _All friends_, the cards and the small windows agree on who is online, and who plays is never missing.
- The window about a community no longer opens over Play or Buy.
- Play on the card of a private server no longer starts another server.
- The filters behind the bell load older notifications when there are too few.
- _Real money_: amounts are no longer cut off on cards, the chosen currency holds with your own price too, and hidden prices
  get no amount.
- One refused request no longer empties all prices of an inventory.
- Bars in _Ranks_ make sense for communities with one owner and millions of members.
- Folding the menu leaves no invisible link and no gap at the side.
- With the keyboard, <kbd>Tab</kbd> follows what is on the screen, and the focus is not lost after pressing something that
  goes away.
- Right to left: dates below the price history, punctuation and amounts are on the right side.
- Many small things in narrow windows: buttons that left the window, uneven margins and names that were cut off without a hint.

[0.4.0]: https://github.com/VoxDroid/RoNoscez/releases/tag/v0.4.0

## [0.3.0] - 2026-12-26

**If you installed 0.1.0 or 0.2.0 from GitHub:** before you update, press _Save a file_ under _Your data_ in the settings,
and _Load a file_ after. RoNoscez now has the same ID as in the Chrome Web Store, and your browser takes it for another
extension. This is only needed once. Whoever has it from the store does not need to do anything.

### Added

- **Real money without typing anything.** RoNoscez finds out what Roblox asks for Robux where you live, and in which
  currency. Choose another one of 45, or write down your own price as before. The amount now also stands next to the
  prices that Roblox itself shows, on cards, passes and next to resellers.
- **Hide by creator or by a word.** After hiding an experience, one press hides everything of its creator, also what they
  make later. Words in the settings hide every experience with one of them in its name.
- **Hide ads**: sponsored experiences, rows and items are gone before you see them. It is off until you turn it on,
  because Roblox's rules do not allow blocking ads.
- _Friends are playing_, _New updates_ and the watched prices can be moved and hidden with **Arrange rows**.
- **Friend requests** are filtered and sorted all together, not only the 18 on the page, and say when they were sent and
  how they came to you.
- **People in search**: how old each account is, and how many friends you share.
- _Friend changes_ also says who took another name.
- **Private server details.** In your inventory, each says for which experience it is and when it ends or renews, with a
  search and what the paid ones cost a month.
- **Message search**, and only what people wrote.
- **Notification filter**: friends, communities, events or experiences, in the list behind the bell.
- **The filters of Charts** are on the results of Roblox's search too.
- **Quick search** finds items and, by any part of their name, your friends.
- **Robux packs compared**: what 1,000 Robux cost in each, where Roblox sells them.
- **Played this week**, on the pictures of the experiences you play most.
- **Events** can be saved to your calendar.

### Fixed

- The price and the day on which an item was last sold stand below each other where there is little room, instead of digit
  by digit. The same for long IDs, amounts in money, and about thirty more places in narrow windows.
- A membership that starts, ends or saves more is no change of a price that you watch.
- _Ranks_ no longer leaves out the rank that nearly everybody has.
- A time such as "2 hours ago" and what a friend plays or their label no longer lie on top of each other on Home.
- Small windows stay clear of the scroll bar and inside of the screen.
- <kbd>Tab</kbd> gets out of the empty search box of Roblox.
- Streamer mode covers the list behind the bell.
- Pages are faster again. Three style rules of 0.2.0 made the browser look through the whole page after every change: the
  page of an experience takes about 3 seconds less work now, and Home about 1.5.
- In Firefox, saving something from a page no longer says that it could not be saved, and _Last online_, _Recently viewed
  items_ and _New updates_ work there.
- RoNoscez says so when it is installed twice, which happens when a new version is loaded from another folder.
- Friends whom Roblox's list of who is online leaves out for a while are no longer shown as gone while they play.
- The price history of an item compares its full price, so a membership no longer makes everything look like a bargain, and a
  price that never changed is one straight line.
- _Lifetime spending_ says the sum of a year again after you press it, and what everything comes to in money.
- Communities that you own come first when they are sorted by rank, and no experience that you hide is in _Quick search_.
- With more than about 1,000 badges, the dates on which you won them no longer stay away.
- When Roblox refuses its list of servers, what is there instead is no longer crooked.
- What is hidden while Home is still loading is not in _New updates_ either.
- The message that a backup was loaded or everything was deleted is there too when that changes the language.
- Paid places that have no label are recognized as such.
- Hidden words are found in large and small letters of every alphabet.
- Lists with more than 300 people, such as a long friends list, have all of the names.
- Passes that nobody can buy do not look free.
- A backup with a price that makes no sense no longer stops _Real money_.

[0.3.0]: https://github.com/VoxDroid/RoNoscez/releases/tag/v0.3.0

## [0.2.0] - 2026-12-26

### Added

- **30 more languages.** RoNoscez speaks the language that Roblox speaks to you, and
  changes with it. Where Roblox itself stays English, as for Russian or Filipino, it
  follows the language in the settings of your account. Another one can be chosen at the
  bottom of the settings page, and open pages change at once: Arabic, Bulgarian,
  Chinese (simplified and traditional), Czech, Danish, Dutch, Filipino, Finnish, French,
  German, Greek, Hindi, Hungarian, Indonesian, Italian, Japanese, Korean, Malay,
  Norwegian, Polish, Portuguese (Brazil), Romanian, Russian, Spanish, Swedish, Thai,
  Turkish, Ukrainian and Vietnamese.
- **Favorite friends** come first on Home, also those that Roblox leaves out there, and
  labels in your own words say who is who.
- **Live friends.** Who is online or playing changes by itself on Home and in your friends
  list, in Roblox's own icons and menus, without loading the page again.
- **Price watch.** Follow the price of an item. The Marketplace lists what you follow, and
  Home says when one got cheaper, dearer, went off sale or came back.
- **Compare badges** with a friend: who has which, since when, and what only they have.
- **New updates.** What was updated of the experiences you play or pinned, on Home, until
  you have looked at it.
- **Folders** for pinned experiences.
- **Events** of an experience: how long until the next one, and which ones there were.
- **Live numbers** on the page of an experience, with how many players came or left.
- **Left after buying**, in the window in which you buy something.
- **Real money** next to prices, once you say what 1,000 Robux cost you. Off until then.
- _Surprise me_ in Charts opens any one of those that fit, _At a glance_ says what you spent
  in an experience, the details of an item since when it is yours, and the price of an
  outfit is sorted by kind.
- **When something was last on sale, and for how much**, under Roblox's words that it is
  not for sale, and in the window that opens under the pointer. Limited items also say on
  which day one was last sold and for how much.
- From right to left where people read that way. The menu cannot be folded there yet.

### Fixed

- An answer that was kept for one part of a page is not used where another part needs a newer one.
- The better server list takes the place of Roblox's newer one on pages in every language, not only in English.
- The details of an item no longer say where it is for sale when it is off sale.
- _Tidy this page_ never offers to hide sponsored parts on pages in another language.
- The menu of the settings page moves to its own line when it does not fit, whatever the width of the window.
- Two copies of RoNoscez in one page cannot make it freeze by putting back their own marks for ever.
- Filters in Charts look up all experiences, in rounds, when Roblox lets only a part of them through at once. Before,
  _Updated today_ found about half of them. What Roblox did not answer about is counted next to the result.
- The quick search closes when Roblox goes to another page below it.
- Searching your communities also finds those in a closed folder.
- _All friends_ still opens when Roblox does not say who is online, and _Friends playing now_ follows what you hide at once.
- The other places of an experience begin with the one where everybody starts, and the one that you are on.
- The price history no longer counts the days on which an item was given away for nothing.
- "Yesterday" is about the calendar, and eleven and a half years are not twelve yet.
- Streamer mode also covers what stands in some windows and messages, and shows a name to the keyboard as it does to the pointer.
- Panels keep a margin in narrow windows on Home and on the page of a badge or an item.
- On the settings page: another section starts at its top, the search finds backups and deleting, the menu no longer covers a
  title in the window under the toolbar button, and the welcome window does not come back after a language was chosen.
- _Do not keep these_ on the welcome page covers everything that RoNoscez notes by itself. Whoever chose it before is not
  asked again: new notes stay off for them.

Not tried with a real account yet: the window in which a trade is made, _Also look while
Roblox is closed_, and a signed-in page of Roblox in another language than English. No
native speaker has read the translations. Edge, Brave and Opera were not tried either.

[0.2.0]: https://github.com/VoxDroid/RoNoscez/releases/tag/v0.2.0

## [0.1.0] - 2026-12-25

First version, with 62 features for experiences, servers, Home, profiles, the
Marketplace, transactions and communities. See [features](docs/features.md).

Not tried with a real account yet: the window in which a trade is made, and _Also
look while Roblox is closed_. Edge, Brave and Opera were not tried either.

[0.1.0]: https://github.com/VoxDroid/RoNoscez/releases/tag/v0.1.0
