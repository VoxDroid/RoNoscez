# Compared with other extensions

Checked on 24 to 26 December 2026. Facts about other extensions come from their store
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
| RoNoscez 0.4.0  |     3 |   332 kB |     111 kB |
| BTRoblox 3.7.1  |    28 |   474 kB |     122 kB |
| RoUtility 1.8.3 |   118 | 4,095 kB |   1,025 kB |

What a visit costs, signed out, with the settings that each extension starts with.
Every number is the median of five visits with a new browser profile, taken in
turns on 26 December 2026 with Chromium on Windows, on a computer that had other
work to do as well. "Busy" is the work of the page on its main thread in the first
eight seconds, Roblox's own work included. RoNoscez was at version 0.3.0. On recorded copies of six pages, 0.4.0 took
about as long.

| Page          | Extension |     Busy | Memory | Requests |
| ------------- | --------- | -------: | -----: | -------: |
| An experience | none      | 6,376 ms |  87 MB |      281 |
|               | RoNoscez  | 5,987 ms |  85 MB |      288 |
|               | BTRoblox  | 6,993 ms |  71 MB |      285 |
|               | RoUtility | 4,251 ms |  78 MB |      329 |
| A profile     | none      | 4,961 ms |  76 MB |      224 |
|               | RoNoscez  | 4,809 ms |  87 MB |      233 |
|               | BTRoblox  | 9,080 ms | 125 MB |      484 |
|               | RoUtility | 5,294 ms |  77 MB |      271 |
| Charts        | none      | 4,978 ms |  83 MB |      531 |
|               | RoNoscez  | 6,293 ms |  87 MB |      537 |
|               | BTRoblox  | 5,326 ms | 109 MB |      533 |
|               | RoUtility | 7,998 ms |  98 MB |      551 |

How to read this:

- Roblox itself does most of the work, and visits differ a lot: single visits to the
  same page took between 2.2 and 4.8 seconds without any extension. Differences of
  less than a second mean little, and RoNoscez cannot make a page faster than no
  extension.
- On Charts, RoNoscez does cost something. That page has hundreds of cards, and the
  browser checks every style rule against each of them. In eleven more visits it
  was 5.2 seconds with RoNoscez and 4.6 without.
- Version 0.2.0 was much slower than this: three style rules made the browser look
  through the whole page after every change, and the page of an experience took
  about 3 seconds more. Measuring for this page is how it was found.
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
