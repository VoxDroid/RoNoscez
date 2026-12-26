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

The exception is _Up to 10 accessories_. People asked for it, Roblox itself
accepts it, and what it changes can be changed back. Even there RoNoscez sends no
change. When you press something in the panel beside your avatar, or undo a step,
it calls the functions that Roblox's own item cards use, and Roblox's editor does
and saves the rest.

At first RoNoscez saved by itself. That meant two programs replacing the same list,
each with its own idea of what was on, and a long row of checks to keep one from
undoing the other. Now there is one list and one that saves it, so:

- what the panel shows is what the editor has, at that moment;
- presses wait for each other, and for Roblox while it is saving;
- when Roblox turns something down, its editor says so and goes back, and the panel
  with it;
- undo only trusts what was saved. After every change it waits until Roblox is done
  and compares. When something else came out than what was pressed, that is what the
  step becomes;
- an undo that concerns several things, like an outfit, is one save;
- it takes a real press, not one from a script of the page. Such a script gains
  nothing here anyway, because it can call the same functions.

[A test](../tests/unit/scripts/changes.test.ts) lists every POST request, so one that
changes something cannot slip in, and names the one file that may ask the editor.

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

There is one exception, on the page of the avatar editor only. The limits on
accessories sit in one function of Roblox, and at first RoNoscez went around them
with a window of its own. That was clumsy: two editors for one avatar, and the
one of Roblox took off what the other had put on. So now
[`editor.ts`](../src/editor.ts) adds to the answer of that one function what it
left out, up to ten accessories. To reach it before Roblox uses it, the script wraps
`Object.defineProperty` on that page, also while the feature is off, and then passes
everything on unchanged. It sends nothing itself and stores nothing, and
with anything unexpected the answer stays that of Roblox. Outfits are left as they
are, because they are meant to replace what is on.

The same file reads what the editor has on, and passes on what you press. For that
it looks at what React keeps next to the page. When Roblox changes its editor so
that this fails, the panel only shows what was on before, without anything to press,
and says so. It also says so when the limits are back.

### 6. Replacing a list instead of adding a second one

Where RoNoscez shows more than Roblox does (badges, servers), it takes the place
of the original instead of repeating it below. Turning the feature off brings
Roblox's version back at once.

### 7. Ads stay until you say otherwise

Roblox forbids blocking ads. So RoNoscez hides none on its own: hiding an
experience, a word, a part of a page or a row on Home leaves paid placements
where they are. Since version 0.3.0 there is one switch for all of them, _Hide
ads_. It is off, and says what Roblox's rules are before anybody turns it on. It
only leaves them out of the page. Requests stay as they are, because stopping them
would need another permission.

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
