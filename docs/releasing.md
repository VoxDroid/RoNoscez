# Releasing

1. Change `version` in `package.json` and add an entry to `CHANGELOG.md`.
2. Run everything:

   ```sh
   pnpm check && pnpm test:coverage && pnpm test:browser && pnpm test:live && pnpm test:firefox
   pnpm run package && pnpm lint:package
   ```

3. Go through the list below.
4. Upload `dist/ronoscez-chrome.zip` and `dist/ronoscez-firefox.zip`.

The Firefox store asks for the source of minified code. Send this repository
without `node_modules`; `pnpm install --frozen-lockfile && pnpm run package`
makes the same files.

For the privacy questions of both stores: no data is collected. `storage` keeps
settings, pins, notes and history in the browser. `alarms` and the optional access
to `friends.roblox.com` are for _Also look while Roblox is closed_, which is off
until somebody turns it on. Access to `www.roblox.com` is
needed to add to its pages.

## By hand, signed in

- [ ] The balance at the top is exact.
- [ ] The menu behind the gear has a RoNoscez entry.
- [ ] Home: rows can be moved and hidden, ads stay.
- [ ] An experience shows won badges with dates, owned passes, and "Your week".
- [ ] The server list takes the place of Roblox's own and starts with close servers. Join one, then go back to it.
- [ ] Quick join starts Roblox.
- [ ] A friend's profile shows mutual friends.
- [ ] Last online shows a time for a friend who was just online, and "Online now"
      for one who is.
- [ ] "Also look while Roblox is closed" asks for permission, and gives it back
      when it is turned off.
- [ ] Friends who played lists the right people, and "Friends who own it" too.
- [ ] Friend requests show when an account was made.
- [ ] A trade says which side is worth more, also in the window where you make one.
- [ ] Inventory search and avatar search find something you own.
- [ ] In the avatar editor, four hats stay on. The panel beside the avatar follows
      every press. Take one off there, undo it, redo it, load the page again, and
      it is still off.
- [ ] Friend changes appears on the Friends page after turning it on.
- [ ] Your spending adds up on the Transactions page, and can be paused.
- [ ] Streamer mode blurs the balance, names and notifications.
- [ ] Declutter hides only what was chosen.
