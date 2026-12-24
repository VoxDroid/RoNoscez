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
settings, pins, notes and history in the browser. Access to `www.roblox.com` is
needed to add to its pages.

## By hand, signed in

- [ ] The balance at the top is exact.
- [ ] The menu behind the gear has a RoNoscez entry.
- [ ] Home: rows can be moved and hidden, ads stay.
- [ ] An experience shows won badges with dates, owned passes, and "Your week".
- [ ] The server browser starts with close servers. Join one, then go back to it.
- [ ] Quick join starts Roblox.
- [ ] A friend's profile shows mutual friends.
- [ ] Friend changes appears on the Friends page after turning it on.
- [ ] Your spending adds up on the Transactions page, and can be paused.
- [ ] Streamer mode blurs the balance, names and notifications.
- [ ] Declutter hides only what was chosen.
