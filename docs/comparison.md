# Compared with other extensions

Checked on 24 December 2026, speed on 25 December, RoNoscez itself on 26 December. Facts about other extensions come from their store
pages, and for the ones with public code from their code. If something here is
wrong or out of date, please open an issue.

## At a glance

|                                                            | Users (Chrome) | Permissions besides `storage`                                        | Hosts besides Roblox | Paid parts | Code                                                                           |
| ---------------------------------------------------------- | -------------: | -------------------------------------------------------------------- | -------------------- | ---------- | ------------------------------------------------------------------------------ |
| **RoNoscez**                                               |            new | alarms; optional `friends.roblox.com`                                | none                 | none       | open, GPL-3.0                                                                  |
| [BTRoblox](https://github.com/AntiBoomz/BTRoblox)          |             4M | request rules, menus, scripting                                      | none                 | none       | public, no license file                                                        |
| [RoPro](https://ropro.io/)                                 |             2M | request rules, notifications, alarms ¹                               | own server           | yes        | closed                                                                         |
| [Roblox+](https://github.com/roblox-plus/extension)        |             1M | alarms, push messages, notifications                                 | own server           | yes        | open; no longer maintained                                                     |
| [RoGold](https://rogold.live/)                             |           700K | request rules, notifications, alarms, menus ²                        | own server           | yes        | closed                                                                         |
| [RoValra](https://github.com/NotValra/RoValra)             |           300K | request rules, scripting; optional cookies and more                  | own server           | cosmetic   | open, GPL-3.0                                                                  |
| [RoSeal](https://github.com/RoSeal-Extension/RoSeal)       |     about 200K | request rules, web requests, alarms; optional cookies and more       | own server           | none       | open, AGPL-3.0; [discontinued](https://www.roseal.live/discontinuation-notice) |
| [RoQoL](https://roqol.io/)                                 |           100K | request rules, cookies, notifications, scripting, web requests ¹     | own server           | yes        | closed                                                                         |
| BetterBLOX                                                 |           100K | request rules, cookies, tabs, notifications and more ²               | own server           | yes        | closed                                                                         |
| [ReBTRoblox](https://github.com/nrmu9/ReBTRoblox)          |             6K | menus, scripting, web requests                                       | none                 | none       | public, no license file                                                        |
| [RoUtility](https://github.com/insane/routility-extension) |             1K | request rules, web requests, scripting, notifications, alarms, menus | own server           | none found | open, MIT                                                                      |

¹ According to chrome-stats.com. ² According to the Firefox store. "Request
rules" is `declarativeNetRequest`, which lets an extension change or block what
the browser sends.

A permission is not proof of anything bad: most of them make a feature possible
that RoNoscez does not have. The point is that you do not need to trust
RoNoscez with more than it uses.

## What the others do that RoNoscez does not

**RoNoscez does not have every feature of the others.** Merging what RoValra,
RoSeal, BTRoblox, ReBTRoblox, RoUtility, Roblox+ and Rotector have gives roughly
330 features. By our own count of 26 December 2026, RoNoscez 0.3.0 has about 109 of
them in full and 27 in part. About 100 are left out on purpose, and about 95 could be
built the way RoNoscez works but were not. The count is a judgement, made by reading
code and settings, so take it as give or take a tenth.

### Left out on purpose

These break Roblox's rules, put the account at risk, or need a server or
permission that RoNoscez does without:

- **Server country, uptime and version.** See below.
- **Anything that changes your account:** bulk unfriending, declining trades,
  managing groups. The one exception is what your avatar wears, which
  Roblox's own editor saves, and
  [this is why](decisions.md#2-read-only-with-one-exception).
- **Finding out who the strangers in a server are**, or when somebody was online
  who hides it. [Why](features.md#players-in-a-server).
- **Playtime** by experience, except for Roblox's own count of this week. A
  count of its own would mean following you all the time.
- **Notifications** for trades, friends or items. They need one more permission.
- **Community trading values** (Rolimons and similar). They need another host.
- **3D previews, asset explorers and downloads.**
- **Complete themes** and older layouts. RoNoscez changes colors only.
- **Stopping requests** for ads and analytics. _Hide ads_ leaves ads out of the page only, and is off until you turn it on.

### Not there yet

The most useful of what is missing is in the avatar editor: moving, turning and
sizing accessories freely, more layers of clothing than the editor allows, and
exact skin colors.

If that matters to you, RoValra and ReBTRoblox are free, have public code and do
much of it.

### Why there is no server region

Roblox does not publish where a server is. The extensions that show it ask the
service that the Roblox app uses to join a game, and pretend to be the app by
changing the browser's identification to `Roblox/WinInet`. You can see this in
the public code of
[RoValra](https://github.com/NotValra/RoValra/blob/f374fee/src/background/background.js#L178),
[RoSeal](https://github.com/RoSeal-Extension/RoSeal/blob/2870555/scripts/build/constants.ts#L159),
[RoUtility](https://github.com/insane/routility-extension/blob/2f59a29/rules/rules.json#L11),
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
| RoNoscez 0.2.0  |     3 |   274 kB |      91 kB |
| BTRoblox 3.7.1  |    31 |   494 kB |     127 kB |
| RoUtility 1.1.3 |    69 | 2,253 kB |     560 kB |

What a visit costs, signed out, with the settings that each extension starts with.
Every number is the median of five visits with a new browser profile, taken in
turns on 25 December 2026 with Chromium on Windows. "Busy" is the work of the page
on its main thread in the first eight seconds, Roblox's own work included.
RoNoscez was smaller then, 156 kB on a page, and has not been measured again since.

| Page          | Extension |     Busy | Memory | Requests |
| ------------- | --------- | -------: | -----: | -------: |
| An experience | none      | 5,971 ms |  77 MB |      282 |
|               | RoNoscez  | 6,007 ms |  85 MB |      285 |
|               | BTRoblox  | 6,763 ms |  90 MB |      286 |
|               | RoUtility | 3,476 ms |  77 MB |      313 |
| A profile     | none      | 2,987 ms |  76 MB |      223 |
|               | RoNoscez  | 3,078 ms |  85 MB |      230 |
|               | BTRoblox  | 5,720 ms | 146 MB |      484 |
|               | RoUtility | 3,654 ms |  66 MB |      275 |
| Charts        | none      | 3,984 ms |  84 MB |      531 |
|               | RoNoscez  | 3,954 ms |  85 MB |      531 |
|               | BTRoblox  | 4,723 ms | 109 MB |      533 |
|               | RoUtility | 4,785 ms |  95 MB |      538 |

How to read this:

- Roblox itself does most of the work, and visits differ a lot: ten visits to the
  page of an experience without any extension took between 5.8 and 9.2 seconds on
  another day. Differences of less than a second mean little, and RoNoscez cannot
  make a page faster than no extension.
- With RoNoscez, a page was busy for at most 0.1 seconds longer than without any
  extension, and used up to 9 MB more memory.
- Version 0.2.0 was measured in another way on 26 December: signed in, with an account that has a long
  history, on a busy computer. Of the time that a page was working, RoNoscez took 1 to 2 percent on Home,
  Friends, Charts, an inventory and the page of an experience, and 5.5 percent on Transactions.
- RoNoscez is not the lightest everywhere: on the page of an experience, the page
  does over a third less work with RoUtility. We have not found out why.
- The extensions do different things, so this is not a contest of equal work.
- The others were not measured. RoPro, RoGold, RoQoL and BetterBLOX are closed,
  and the rest would have to be built first.

Measure it yourself with `node tests/bench/bench.ts 5 name=folder`, where the
folder is an unpacked extension.

## Roblox's rules

On 11 December 2026 Roblox
[reminded](https://devforum.roblox.com/t/a-reminder-about-third-party-apps-launchers-and-extensions/5027773)
makers of extensions of its Terms of Use. How RoNoscez relates to them:

| Not allowed                                                | RoNoscez                                                                                                                                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Blocking ads or analytics                                  | Blocks no request, and hides no ads on its own. **_Hide ads_ leaves them out of the page**, which these rules do not allow. That is why it is off until you turn it on, and says so. |
| Spoofing device or system signals                          | Changes no request itself. In the avatar editor it lets Roblox's own editor keep up to ten accessories on, which that editor then saves. It can be turned off.                       |
| Harvesting credentials or data around the privacy controls | Has no permission to read cookies, and shows only what Roblox shows you.                                                                                                             |
| Automating or running several clients                      | Joins a server only when you press a button.                                                                                                                                         |
| Replacing parts of the app, such as themes                 | Does not touch the app. **Colors changes the look of the website**, which the text does not mention. That is a grey area, so it is off until you turn it on.                         |

Two honest remarks. Roblox names OAuth and Open Cloud as the supported ways to
read user data; like every extension in this list, RoNoscez reads the same web
services that the website uses, and Roblox can change or close them. And only
Roblox can say what its rules allow: this project is not approved by Roblox, and
nobody can promise that using an extension carries no risk.
