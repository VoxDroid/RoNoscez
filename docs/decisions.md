# Decisions

Why things are the way they are. Newest last.

### 1. No server, and only the `storage` permission

Most large Roblox extensions run a server and ask for permissions to change
requests. Both make features possible, and both have to be trusted. RoNoscez
gives up those features: no server region, no notifications, no trading values.
In return there is nothing to leak, nothing to pay for, and nothing that stops
working when a server is switched off.

### 2. Read only

RoNoscez never changes anything on an account. A bug can show a wrong number, but
it cannot spend, send, unfriend or unequip.

### 3. No framework

A framework adds its size to every page, and solves a problem this project does
not have: most panels are drawn once. A helper of 60 lines creates elements, and
`AbortSignal` does what component lifecycles are for.

### 4. One list of features

The settings page, the defaults and the runtime all read `src/catalog.ts`. A
feature without code or without texts does not compile or fails a test.

### 5. Not replacing functions of the page

Some extensions replace `fetch`, `history` or parts of React to learn what the
page does. That is fragile, can be noticed, and can break the site. RoNoscez
reads the address, the DOM and public answers.

### 6. Replacing a list instead of adding a second one

Where RoNoscez shows more than Roblox does (badges, servers), it takes the place
of the original instead of repeating it below. Turning the feature off brings
Roblox's version back at once.

### 7. Paid placements stay

Roblox forbids blocking ads. Hiding an experience or a row on Home therefore
never hides paid placements, and there is no switch for it.

### 8. Settings store only what differs

A setting that equals the default is not saved, so a better default in a later
version reaches everyone who did not choose otherwise.

### 9. Icons made in Blender, from code

The mark is a brick with two studs that are also the eyes of an owl. _Noscez_
comes from Latin _noscere_, to know. The scenes are Python files, so every icon
can be made again with one command and changes can be reviewed. Small sizes have
their own model with larger eyes.

### 10. Notes are kept out of the way, not locked away

Notes sit in a closed shadow root, so that tools that record a page do not come
across them. A script that looks for them can still get them, with `window.find`
or by listening for keys. Only a frame with a page of the extension would stop
that. It would need files that websites can load, which makes every visitor with
RoNoscez recognizable to Roblox, and it would be slower. So the notes stay in the
page, and [the privacy page](../PRIVACY.md#what-roblox-could-see) says what that
means.

### 11. Only real clicks count

Everything RoNoscez draws ignores events that a script made up. Otherwise a script
in the page could open the quick search or press "Unpin" for you. The
keyboard and assistive technology produce real events; a press through the
accessibility interface of Windows was checked in Chromium.
