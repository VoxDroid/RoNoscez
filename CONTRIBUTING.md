# Contributing

Thank you for helping. Bug reports are as welcome as code.

## Reporting a bug

Say which page you were on, what you expected and what you saw. Lines that start
with `[RoNoscez]` in the browser console help a lot. Never post your
`.ROBLOSECURITY` cookie, and check screenshots for private things.

## Setting up

```sh
npm install --global pnpm@10.30.1
pnpm install
pnpm dev      # builds again after every change
```

Load `dist/chrome` as described in the [README](README.md#install). After a change,
press the reload button of the extension and reload the Roblox page.

## Before a pull request

```sh
pnpm check && pnpm test:coverage && pnpm test:browser
```

All kinds of coverage must stay at 100%. Do not exclude lines from it: if code
cannot be reached, delete it.

## What fits

- Something you would miss on every visit to Roblox.
- It works with the `storage` permission and with Roblox's own services.
- It only reads. There is [one exception](docs/decisions.md#2-read-only-with-one-exception),
  and there should not be a second one.
- It respects [Roblox's rules](docs/comparison.md#robloxs-rules).

Read [decisions](docs/decisions.md) before proposing something that goes against
one of them.

Write your own code. Several other extensions have licenses that do not allow
copying into this project, or no license at all.

## Adding a feature

1. Describe it in `src/catalog.ts`: section, pages, default and options.
2. Write it in `src/features/<section>/`. It is a function that gets a context:

   ```ts
   export const example: Run<'example'> = async ({ api, page, signal, place, first }) => {
     const anchor = await first('.some-roblox-element');
     const { root, body } = panel(t('example'), 'example');
     place(root, 'after', anchor);
     // ...
   };
   ```

   Pass `signal` to everything that takes one. That is all the cleanup there is.
3. Add it to `src/features/index.ts`.
4. Add its texts to `locales/en.json`: `f_example`, `f_example_about`, and
   `f_example_o_<option>` for every option. Then add them to every other file there, or
   the tests complain.
5. Test it in `tests/unit/features/`, with slow answers, empty answers, errors, and
   turning it off halfway.
6. Add it to `docs/features.md` and `CHANGELOG.md`.

The compiler and the tests complain when a step is missing, except for the last.

## Languages

Every language is one file in `locales`, by its
[code](https://developer.chrome.com/docs/extensions/reference/api/i18n#locales), such as
`de.json` or `pt_BR.json`. The texts were not all read by people who grew up with the language, so
corrections are welcome: change the text in that file and open a pull request.

- Keep `$1`, `$2`: they become numbers, names and dates, and they can move.
- Use the words that Roblox uses on its own pages for the same thing.
- Buttons and choices have little room.
- Texts that end in `_one` and `_other` are for "1 friend" and "2 friends". Languages have
  more or fewer of these forms.

`node scripts/languages.ts de` says what is missing or wrong in `de.json`.

To add a language, make its file, put its code in `src/core/language.ts` and its own name in
`src/options/languages.ts`. If accounts can be set to it but Roblox shows no pages in it, it also
belongs in `PAGES_STAY_ENGLISH`.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org): `feat(servers): …`,
`fix: …`, `docs: …`. One change per commit.
