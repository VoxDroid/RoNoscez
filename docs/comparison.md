# Compared with other extensions

Checked on 24 December 2026. Facts about other extensions come from their store
pages, and for the ones with public code from their code. If something here is
wrong or out of date, please open an issue.

## At a glance

|                                                            | Users (Chrome) | Permissions besides `storage`                                    | Hosts besides Roblox | Paid parts | Code                                                                           |
| ---------------------------------------------------------- | -------------: | ---------------------------------------------------------------- | -------------------- | ---------- | ------------------------------------------------------------------------------ |
| **RoNoscez**                                               |            new | alarms; optional `friends.roblox.com`                            | none                 | none       | open, GPL-3.0                                                                  |
| [BTRoblox](https://github.com/AntiBoomz/BTRoblox)          |             4M | request rules, menus, scripting                                  | none                 | none       | public, no license file                                                        |
| [RoPro](https://ropro.io/)                                 |             2M | request rules, notifications, alarms ¹                           | own server           | yes        | closed                                                                         |
| [Roblox+](https://github.com/roblox-plus/extension)        |             1M | alarms, push messages, notifications                             | own server           | yes        | open; no longer maintained                                                     |
| [RoGold](https://rogold.live/)                             |           700K | request rules, notifications, alarms, menus ²                    | own server           | yes        | closed                                                                         |
| [RoValra](https://github.com/NotValra/RoValra)             |           300K | request rules, scripting; optional cookies and more              | own server           | cosmetic   | open, GPL-3.0                                                                  |
| [RoSeal](https://github.com/RoSeal-Extension/RoSeal)       |     about 200K | request rules, web requests, alarms; optional cookies and more   | own server           | none       | open, AGPL-3.0; [discontinued](https://www.roseal.live/discontinuation-notice) |
| [RoQoL](https://roqol.io/)                                 |           100K | request rules, cookies, notifications, scripting, web requests ¹ | own server           | yes        | closed                                                                         |
| BetterBLOX                                                 |           100K | request rules, cookies, tabs, notifications and more ²           | own server           | yes        | closed                                                                         |
| [ReBTRoblox](https://github.com/nrmu9/ReBTRoblox)          |             6K | menus, scripting, web requests                                   | none                 | none       | public, no license file                                                        |
| [RoUtility](https://github.com/reqonn/routility-extension) |             1K | request rules, scripting, notifications, alarms, menus           | own server           | none found | open, MIT                                                                      |

¹ According to chrome-stats.com. ² According to the Firefox store. "Request
rules" is `declarativeNetRequest`, which lets an extension change or block what
the browser sends.

A permission is not proof of anything bad: most of them make a feature possible
that RoNoscez does not have. The point is that you do not need to trust
RoNoscez with more than it uses.

## What the others do that RoNoscez does not

**RoNoscez does not have every feature of the others.** Merging what RoValra,
RoSeal, BTRoblox, ReBTRoblox, RoUtility, Roblox+ and Rotector have gives roughly
285 features. By our own count RoNoscez has 36 of them in full and 19 in part. Of
the other 230, about 75 are left out on purpose, and about 155 could be built the
way RoNoscez works but are not. The count is a judgement, made by reading
code and settings, so take it as give or take a tenth.

### Left out on purpose

These break Roblox's rules, put the account at risk, or need a server or
permission that RoNoscez does without:

- **Server country, uptime and version.** See below.
- **Anything that changes your account:** wearing more accessories than the
  editor allows, bulk unfriending, declining trades, managing groups.
- **Playtime** by experience, except for Roblox's own count of this week. A
  count of its own would mean following you all the time.
- **Notifications** for trades, friends or items. They need one more permission.
- **Community trading values** (Rolimons and similar). They need another host.
- **3D previews, asset explorers and downloads.**
- **Complete themes** and older layouts. RoNoscez changes colors only.
- **Hiding ads** and sponsored experiences.

### Not there yet

The most useful of what is missing:

- **Menu:** hiding and reordering its entries, and hiding the counts.
- **Communities:** folders and an order of your own, requests to join that are
  waiting, finding a member by name.
- **Friends:** filters and sorting for friends and requests, "follows you", exact
  counts, a preview of a person under the pointer.
- **Profiles:** the saved outfits of somebody, what they wear by category.
- **Items:** the bundle an item belongs to, its price before, the list of owners.
- **Trades and transactions:** search by item, filters, export as a table.
- **Home:** rows for what friends play and what was updated.
- **Other languages.** RoNoscez speaks English only.

If those matter to you, RoValra and ReBTRoblox are free, have public code and do
many of them.

### Why there is no server region

Roblox does not publish where a server is. The extensions that show it ask the
service that the Roblox app uses to join a game, and pretend to be the app by
changing the browser's identification to `Roblox/WinInet`. You can see this in
the public code of
[RoValra](https://github.com/NotValra/RoValra/blob/f374fee/src/background/background.js#L178),
[RoSeal](https://github.com/RoSeal-Extension/RoSeal/blob/2870555/scripts/build/constants.ts#L159),
[RoUtility](https://github.com/reqonn/routility-extension/blob/5d653e3/rules.json#L11),
[BTRoblox](https://github.com/AntiBoomz/BTRoblox/blob/7f0cc7a/js/feat/serverdetails.js#L323) and
[ReBTRoblox](https://github.com/nrmu9/ReBTRoblox/blob/be20171/src/platform/netRules.ts#L13).
Since December 2026 Roblox names
["spoofing device and OS signals"](https://devforum.roblox.com/t/a-reminder-about-third-party-apps-launchers-and-extensions/5027773)
as a violation of its terms, for extensions too.

RoNoscez uses the order in which Roblox itself lists the closest servers. You
get the good connection, but not the name of the country.

## Speed

What is loaded into every Roblox page, before compression and after:

|                 | Files |     Size | Compressed |
| --------------- | ----: | -------: | ---------: |
| RoNoscez 1.0.0  |     3 |   122 kB |      41 kB |
| BTRoblox 3.7.1  |    31 |   494 kB |     127 kB |
| RoUtility 1.1.3 |    69 | 2,253 kB |     560 kB |

What a visit costs, signed out, with the settings that each extension starts with.
Every number is the median of five visits with a new browser profile, taken in
turns on 24 December 2026 with Chromium on Windows. "Busy" is the work of the page
on its main thread in the first eight seconds, Roblox's own work included.

| Page          | Extension |     Busy | Memory | Requests |
| ------------- | --------- | -------: | -----: | -------: |
| An experience | none      | 8,328 ms |  77 MB |      283 |
|               | RoNoscez  | 9,521 ms |  82 MB |      287 |
|               | BTRoblox  | 9,003 ms |  76 MB |      283 |
|               | RoUtility | 5,786 ms |  77 MB |      321 |
| A profile     | none      | 4,633 ms |  76 MB |      225 |
|               | RoNoscez  | 4,546 ms |  86 MB |      228 |
|               | BTRoblox  | 4,579 ms |  76 MB |      224 |
|               | RoUtility | 5,535 ms |  76 MB |      288 |
| Charts        | none      | 5,243 ms |  83 MB |      540 |
|               | RoNoscez  | 5,092 ms |  83 MB |      539 |
|               | BTRoblox  | 5,435 ms |  83 MB |      540 |
|               | RoUtility | 5,695 ms |  95 MB |      549 |

How to read this:

- Roblox itself does most of the work, and visits differ a lot: ten visits to the
  page of an experience without any extension took between 5.8 and 9.2 seconds.
  Differences of less than a second mean little, and RoNoscez cannot make a page
  faster than no extension.
- The code of RoNoscez itself takes about 80 ms on the page of an experience. The
  browser's profiler counted that in ten visits. In the same visits the whole page
  took 7.4 seconds with it and 7.1 without, again as medians.
- RoNoscez is not the lightest everywhere: on the page of an experience, the page
  does about a third less work with RoUtility. We have not found out why.
- The extensions do different things, so this is not a contest of equal work.
- The others were not measured. RoPro, RoGold, RoQoL and BetterBLOX are closed,
  and the rest would have to be built first.

Measure it yourself with `node tests/bench/bench.ts 5 name=folder`, where the
folder is an unpacked extension.

## Roblox's rules

On 11 December 2026 Roblox
[reminded](https://devforum.roblox.com/t/a-reminder-about-third-party-apps-launchers-and-extensions/5027773)
makers of extensions of its Terms of Use. How RoNoscez relates to them:

| Not allowed                                                | RoNoscez                                                                                                                                                     |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Blocking ads or analytics                                  | Blocks nothing. Paid placements cannot be hidden, not even by hiding an experience or a row on Home.                                                         |
| Spoofing device or system signals                          | Changes no request.                                                                                                                                          |
| Harvesting credentials or data around the privacy controls | Has no permission to read cookies, and shows only what Roblox shows you.                                                                                     |
| Automating or running several clients                      | Joins a server only when you press a button.                                                                                                                 |
| Replacing parts of the app, such as themes                 | Does not touch the app. **Colors changes the look of the website**, which the text does not mention. That is a grey area, so it is off until you turn it on. |

Two honest remarks. Roblox names OAuth and Open Cloud as the supported ways to
read user data; like every extension in this list, RoNoscez reads the same web
services that the website uses, and Roblox can change or close them. And only
Roblox can say what its rules allow: this project is not approved by Roblox, and
nobody can promise that using an extension carries no risk.
