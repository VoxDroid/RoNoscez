# Privacy

Last changed: 27 December 2026

**RoNoscez collects nothing.** There is no server, no analytics and no account.
The people who make it get nothing from your browser.

## What it saves

In your browser, in the extension's own storage. Websites cannot open it:

| What                                                                                          | When                                                                                |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Settings that differ from the defaults                                                        | when you change them                                                                |
| Pinned and hidden experiences and folders for them, order of the rows on Home and of the menu | when you choose them                                                                |
| Your favorite friends, and the labels you give to friends                                     | when you choose them                                                                |
| Items whose price you watch, with the price and the day you began                             | when you press _Watch the price_                                                    |
| The currency you choose, and what 1,000 Robux cost you                                        | if you say it in the settings                                                       |
| What Roblox asks for Robux where you are, and in which currency                               | once a day while _Real money_ is on                                                 |
| Words and creators whose experiences you hide, and which experiences those creators have      | when you hide them                                                                  |
| Whether the menu is folded, order and folders of your communities                             | when you change them                                                                |
| The language you choose, and the one Roblox last had                                          | when you choose one, and when you open Roblox                                       |
| The language in the settings of your account, and your user ID                                | where Roblox shows its pages in English                                             |
| The parts of pages that you hide                                                              | when you choose them                                                                |
| Whether you ever used Streamer mode                                                           | when you turn it on                                                                 |
| Private notes                                                                                 | when you write them                                                                 |
| The last servers you joined through RoNoscez                                                  | when you join; can be turned off                                                    |
| The last items you looked at                                                                  | when you open an item; can be turned off                                            |
| When you last opened or played each experience, up to 500                                     | when you open it or press _Play_ or _Seen_; _New updates_ can be turned off         |
| When a friend was last online, and in which experience, and your user ID                      | while Roblox is open, or always if you choose that; _Last online_ can be turned off |
| What you bought or sent, for how much, and to whom, and your user ID                          | only if you press _Add it all up_ in _Lifetime spending_                            |
| Your friends list, and who joined or left it, or took another name                            | only if you turn on _Friend changes_                                                |

One thing is kept elsewhere: what you are looking for in _Find in Charts_, the words of a search in Roblox that you
filter with it, and how far down the results you were, stay in the tab, so that it is all still there when you come back
from an experience. Pages of Roblox can read it, and it is gone when you close the tab.

On the settings page, _Your data_ shows most of it and deletes all of it. Removing
the extension deletes it too. A backup file is written only when you ask for it. It
contains everything in this table, for every Roblox account that was used in this browser.

In Firefox, RoNoscez does not run in private windows. In a private window of another
browser, it does not add to the servers, the items, the experiences
you opened, your spending, the friends list or the times friends were online. What you choose or write yourself is saved there too.
_Real money_ does not look up the price of Robux there.

If several people use the same browser profile, they share this data, also pinned
experiences and watched prices. Only the
friends lists, your favorite friends and labels, and the times friends were online are kept apart for each Roblox
account, and on Roblox your spending is shown only while the account that it belongs to is signed in.

### What Roblox could see

What RoNoscez draws in a page is part of that page, and scripts of the page can
read a page. So Roblox could see, for example, your pins, your recently viewed
items, your favorite friends and their labels, or a note while they are on the screen, just as with every extension that
adds to a website. Cards and parts of pages that you hide have a mark in the page, because that is how they are hidden. The words and
creators that you chose are not written into it. Nothing suggests that Roblox looks for any of this.

Notes get some extra care: they sit in a closed part of the page, so tools that
copy what is in a page do not pick them up. That is no wall. A tool that logs key
presses sees what you type, and a script that is after your notes can find them.
Do not write passwords or other secrets in a note.

## Who it talks to

Only Roblox (`https://*.roblox.com`). Requests are sent with your Roblox
sign-in, just like those of the website, because some answers depend on who you
are. Pictures come from `rbxcdn.com`, which is also Roblox. An answer that points
to another address is not followed. What Roblox does with requests is described in
[Roblox's privacy policy](https://www.roblox.com/info/privacy).

While the pointer rests on a link to a page of Roblox, your browser may fetch that
page ahead, with your sign-in, as if you had opened it. Its scripts do not run
until you go there. _Faster pages_ turns this off.

It sends no changes to your account. What you press in _Up to 10 accessories_ is
passed to Roblox's own avatar editor, which saves it as always. A table that you save from _Lifetime
spending_ or _All transactions_ is written to your computer and sent nowhere.

_Message search_ reads your inbox while you search it, _Notification filter_ your
notifications when you open the bell, and _Private server details_ the list of your
private servers when you look at it. None of that is saved. Opening a message from a
search marks it as read, as opening it in Roblox does.

What you type in the quick search goes to Roblox's own searches for experiences, items, people and communities, and
your friends list is read to find friends by a part of their name.

What it asks for is listed in [Roblox services](docs/roblox-services.md). Nearly
all of it is asked when you open a page or press something. Three questions are
repeated: which of your friends are online, every two minutes while Roblox is
open, where the friends on the screen are, every 30 seconds while you look at Home
or your friends list, and how many people play an experience, every minute while its page is on the screen. Once a day it looks up what the creators that you
hide have made since, and what Robux cost where you live while _Real money_ is on. Where the pages are in English, it also asks once a day, and on the page of your settings each time, which language your
account is set to. If you turn on _Also look while Roblox is closed_, it is asked for as long as
your browser runs, and Roblox may then show you as online. That
choice counts for the whole browser profile: it looks for the friends of whoever
used Roblox there last, until that person signs out.

## What it may do

| Permission                           | Why                                                                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage`                            | to save what is in the table above                                                                                                          |
| `alarms`                             | a timer for _Also look while Roblox is closed_; not used until you turn that on                                                             |
| Read and change `www.roblox.com`     | to add to its pages                                                                                                                         |
| Read and change `friends.roblox.com` | only for _Also look while Roblox is closed_. Your browser asks you when you turn it on for the first time, and turning it off gives it back |

It cannot see other websites, change requests or open the cookies of your browser.
Like every extension that adds to a website, it could read what is on the pages of
www.roblox.com, also on the one where you sign in. It does not read your password.
The one secret that it takes from a page is the token that Roblox asks for with some
questions, and that goes back to Roblox only.

## In the words of the stores

What RoNoscez learns from pages and services of Roblox is used only for the features
that you see. That use complies with the
[Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/),
including the Limited Use requirements. The same goes for Microsoft Edge and every
other browser. Nothing is sold, passed on, or used for ads or to judge anybody, and
no person can read it but you.

RoNoscez does not ask how old anybody is and learns nothing about children that it
could pass on.

## Questions

Ask them on [GitHub](https://github.com/VoxDroid/RoNoscez/issues). Do not write
anything private there.
