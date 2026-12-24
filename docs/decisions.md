# Decisions

Why things are the way they are. Newest last.

### 1. No server, and as few permissions as possible

Most large Roblox extensions run a server and ask for permissions to change
requests. Both make features possible, and both have to be trusted. RoNoscez
gives up those features: no server region, no notifications, no trading values.
In return there is nothing to leak, nothing to pay for, and nothing that stops
working when a server is switched off.

### 2. Read only, with one exception

A bug in RoNoscez can show a wrong number, but it cannot spend, send or unfriend,
because there is no code that does.

The exception is _Wear up to 10 accessories_. People asked for it, Roblox itself
accepts it, and what it changes can be changed back. Saving replaces the whole
list of what an avatar wears, so a mistake would take things off. That is why:

- it saves only after a press of its own button;
- right before that, it asks Roblox again who is signed in and what they wear. If
  either is not exactly as it was when the window opened, it sends nothing;
- an answer that is not fully understood stops it, where other features would skip
  the odd part;
- everything that is not an accessory goes back exactly as it came;
- the request goes out at once or not at all, and never again without a new look at
  who and what. After anything but a clear yes, the window shows what is really
  worn.

It does not change Roblox's own editor, as other extensions do. That needs code
inside of Roblox's page, which breaks whenever the page changes.

[A test](../tests/unit/scripts/changes.test.ts) lists every request that could change
something, so a second one cannot slip in.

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

### 9. An eye that opens

_Noscez_ comes from Latin _noscere_, to know. The mark is an eye whose pupil is a
lowercase n, and the pupil opens the more there is to know: wide for somebody who
is online or a server with room, a slit for one that is full. It is drawn as
plain, flat shapes in one SVG file. An earlier mark, an owl made in Blender, was
dropped: it did not fit the flat interface of Roblox.

### 10. Notes are kept out of the way, not locked away

Notes sit in a closed shadow root, so that tools that copy what is in a page do
not pick them up. A script can still get them, with `window.find` or by listening
for keys. Only a frame with a page of the extension would stop
that. It would need files that websites can load, which makes every visitor with
RoNoscez recognizable to Roblox, and it would be slower. So the notes stay in the
page, and [the privacy page](../PRIVACY.md#what-roblox-could-see) says what that
means.

### 11. Only real clicks count

Everything RoNoscez draws ignores events that a script made up. Otherwise a script
in the page could open the quick search or press "Unpin" for you. The
keyboard and assistive technology produce real events; a press through the
accessibility interface of Windows was checked in Chromium.

### 12. Last online is written down, not looked up

Roblox no longer says when somebody was last online. RoNoscez has no server that
could keep track, so the browser does it: it asks Roblox which friends are online now, as
the site does itself, and remembers it. One tab asks for all tabs, every two
minutes, and only while Roblox is open.

Looking while Roblox is closed needs the background script to read
`friends.roblox.com`, and may show the person as online. So it is a choice of its
own, the browser asks for that one address only at that moment, and the
permission goes back when the choice is undone. `alarms` is the timer for it. The
timer does not exist until then.
