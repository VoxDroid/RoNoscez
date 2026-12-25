# Security

## Reporting a problem

Please do not open a public issue. Use _Security → Report a vulnerability_ on the
GitHub page of this project. Say what an attacker could do and how to see it
happen. Only the latest version gets fixes.

## What it has to withstand

| Someone who                                  | could try to                           | What stops them                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| names an experience, badge, item or person   | run code in the page through that text | Text is only ever inserted as text. There is no `innerHTML` or `eval`. Links and picture addresses are built from checked values.                                                                                                                                                                                                             |
| runs code in a Roblox page                   | use the extension's powers             | The bridge accepts only a place and a server, and hands them to a function the page could already call. In the avatar editor it also takes the numbers of things that were on before, and passes them to the functions of Roblox's own item cards. Buttons and shortcuts react to real key presses and clicks only, not to those of a script. |
| writes a backup file and gets you to load it | plant code or break the extension      | Everything is checked and cut to fixed limits before anything is saved, in one go. A file that does not fit changes nothing, and loading asks first.                                                                                                                                                                                          |
| changes an answer of Roblox                  | confuse the extension                  | Every answer is checked against a description. What does not fit is refused, redirects are not followed, and lists that never end are cut off.                                                                                                                                                                                                |
| takes over a package this project uses       | get into the extension                 | Nothing from other packages is in the extension. Tools are pinned by a lock file, and new releases wait three days.                                                                                                                                                                                                                           |

What RoNoscez cannot protect you from:

- **Other extensions** with access to roblox.com, and programs on your computer.
- **Scripts of the Roblox page reading what is on the page.** That includes
  everything RoNoscez adds to it, also private notes. See
  [what Roblox could see](PRIVACY.md#what-roblox-could-see).

## Limits by design

- Two permissions, `storage` and `alarms`, and one website. Reading
  `friends.roblox.com` from the background is optional, asked for only when
  somebody turns that on, and given back when they turn it off.
- Requests go to `https://<name>.roblox.com` only; the check is in one place.
- No request of RoNoscez changes something on an account. What the avatar wears is
  saved by Roblox's own editor, after a press
  ([why and how](docs/decisions.md#2-read-only-with-one-exception)).
- The token that Roblox requires for POST requests is sent only to Roblox and never
  saved.
- Files of the extension cannot be loaded by websites.
