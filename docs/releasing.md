# Releasing

1. Change `version` in `package.json` and add an entry to `CHANGELOG.md`.
2. Run everything:

   ```sh
   pnpm check && pnpm test:coverage && pnpm test:browser && pnpm test:live && pnpm test:firefox
   pnpm run package && pnpm lint:package
   ```

3. Go through the list below.
4. Put `dist/ronoscez-chrome.zip` and `dist/ronoscez-firefox.zip` into the release on GitHub. The Chrome Web Store gets
   `dist/ronoscez-chrome-store.zip`: the same without the `key`, which the store puts in itself. That key gives RoNoscez
   the same ID everywhere. It must never change, because everything that people saved belongs to the ID.
5. Publish the website again, so that it knows the new features. This makes it in `dist/site`, and replaces the branch
   `gh-pages`, which holds nothing else:

   ```sh
   pnpm site
   git -C dist/site init -b gh-pages
   git -C dist/site add .
   git -C dist/site commit -m "Website"
   git -C dist/site push --force https://github.com/VoxDroid/RoNoscez.git gh-pages
   ```

   GitHub serves that branch at <https://voxdroid.github.io/RoNoscez/>, as set under _Settings_, _Pages_. In
   `scripts/site.ts`, `IN_STORE` is the version that the Chrome Web Store has. While it is an older one, the page says so:
   change it and publish again when the store has caught up.

The texts, pictures and answers for the stores are in [store.md](store.md).

The pictures are drawn by scripts, after a build: `node scripts/shots.ts` takes those of the README and the website on Roblox itself,
`node scripts/store.ts` those of the stores, and `node scripts/promo.ts` the banner, the promo tiles and
[the picture](images/social-preview.png) that a link to the repository shows elsewhere. GitHub takes that last one only by
hand: _Settings_, _General_, _Social preview_.

## By hand, signed in

- [ ] The balance at the top is exact.
- [ ] The menu behind the gear has a RoNoscez entry.
- [ ] Home: rows can be moved and hidden, ads stay. With _Hide ads_ they are gone, also on the page of an item.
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
