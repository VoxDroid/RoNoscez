# Roblox services

Everything that RoNoscez asks Roblox for. All of it only reads. The addresses are the ones the website itself uses; most are not documented, so every answer
is checked before use and a change by Roblox leads to a clear message instead of
wrong numbers. The code is in [`src/api`](../src/api).

| Service           | Path                                                                                  | Used for                                                                                                              | Kept for   |
| ----------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------- |
| `apis`            | `/universes/v1/places/{id}/universe`                                                  | which experience a place belongs to                                                                                   | 1 h        |
| `games`           | `/v1/games?universeIds=`                                                              | numbers and dates, up to 50 at a time; one every minute for _Live numbers_                                            | 1 min      |
| `games`           | `/v1/games/votes?universeIds=`                                                        | rating, up to 50 at a time                                                                                            | 1 min      |
| `games`           | `/v1/games/{place}/servers/Public`                                                    | servers by number of players                                                                                          | 15 s       |
| `games`           | `/v2/games/{place}/servers/Public?orderBy=BestLatency` ✱                              | the closest servers                                                                                                   | 15 s       |
| `games`           | `/v2/groups/{id}/games`                                                               | experiences of a community                                                                                            | 5 min      |
| `develop`         | `/v2/universes/{id}/places`                                                           | places                                                                                                                | 10 min     |
| `badges`          | `/v1/universes/{id}/badges`                                                           | badges                                                                                                                | 10 min     |
| `badges`          | `/v1/users/{id}/badges/awarded-dates` ✱                                               | when you won them, and a friend you compare with                                                                      | 5 min      |
| `apis`            | `/game-passes/v1/universes/{id}/game-passes`                                          | passes                                                                                                                | 5 min      |
| `users`           | `/v1/users/{id}`                                                                      | join date and names                                                                                                   | 10 min     |
| `locale`          | `/v1/locales/user-locale`                                                             | the language of your account, once a day on English pages, and always on /my/account                                  | –          |
| `users`           | `/v1/users` (POST)                                                                    | names of many people at once                                                                                          | –          |
| `users`           | `/v1/usernames/users` (POST)                                                          | a person by name                                                                                                      | –          |
| `friends`         | `/v1/users/{id}/friends/find` ✱                                                       | your friends list, also for the quick search                                                                          | 1 min      |
| `friends`         | `/v1/users/{id}/friends/online` ✱                                                     | who is online now, asked every 2 min                                                                                  | –          |
| `friends`         | `/v1/my/friends/requests` ✱                                                           | when and how friend requests were sent, up to ten answers of a hundred                                                | 1 min      |
| `presence`        | `/v1/presence/users` (POST) ✱                                                         | where the friends on the screen are now, every 30 s while you look at Home or your friends                            | –          |
| `friends`         | `/v1/users/{id}/friends/statuses` ✱                                                   | whether somebody is a friend                                                                                          | 1 min      |
| `friends`         | `/v1/users/{id}/friendsWhoPlayed` ✱                                                   | friends who played an experience                                                                                      | 5 min      |
| `inventory`       | `/v1/users/{id}/assets/collectibles`                                                  | limited items                                                                                                         | 5 min      |
| `avatar`          | `/v2/avatar/users/{id}/avatar`                                                        | the current outfit                                                                                                    | 5 min      |
| `apis`            | `/profile-insights-api/v1/multiProfileInsights` (POST) ✱                              | mutual friends, since when you are friends, how old an account is; up to 50 people at a time                          | 5 min      |
| `apis`            | `/user-profile-api/v1/user/profiles/get-profiles` (POST)                              | names of more than 100 people, 200 at a time                                                                          | –          |
| `groups`          | `/v2/users/{id}/groups/roles`                                                         | communities in common, your role and rank, friends in a community                                                     | 5 min      |
| `inventory`       | `/v1/users/{id}/items/{type}/{id}/is-owned`                                           | friends who own an item                                                                                               | 10 min     |
| `inventory`       | `/v1/users/{id}/categories`                                                           | which lists an inventory has                                                                                          | 1 h        |
| `inventory`       | `/v2/users/{id}/inventory/{type}`                                                     | inventory search                                                                                                      | 5 min      |
| `badges`          | `/v1/badges/{id}`                                                                     | one badge and the experience it is from                                                                               | 1 min      |
| `apis`            | `/developer-products/v2/universes/{id}/developerproducts`                             | products sold inside                                                                                                  | 5 min      |
| `apis`            | `/parental-controls-api/v1/parental-controls/get-top-weekly-screentime-by-universe` ✱ | your week                                                                                                             | 5 min      |
| `catalog`         | `/v1/catalog/items/{id}/details`                                                      | one item                                                                                                              | 1 min      |
| `catalog`         | `/v1/catalog/items/details` (POST)                                                    | many items                                                                                                            | –          |
| `economy`         | `/v2/assets/{id}/details`                                                             | when an item was updated                                                                                              | 1 h        |
| `economy`         | `/v1/users/{id}/currency` ✱                                                           | your balance                                                                                                          | 1 min      |
| `apis`            | `/marketplace-sales/v1/item/{id}/resale-data`                                         | price history                                                                                                         | 10 min     |
| `apis`            | `/marketplace-items/v1/items/details` (POST)                                          | how many of an item were sold, to whom it may be, and when its sale ended                                             | –          |
| `apis`            | `/explore-api/v1/get-sorts`                                                           | every chart with what is in it, about five requests                                                                   | 5 min      |
| `apis`            | `/transaction-records/v1/users/{id}/transactions` ✱                                   | your purchases, and the other kinds                                                                                   | 5 min      |
| `apis`            | `/search-landing-page-api/v1` ✱                                                       | the experiences you played of late, for _New updates_                                                                 | 1 min      |
| `apis`            | `/virtual-events/v2/universes/{id}/experience-events`                                 | events of an experience, two requests                                                                                 | 5 min      |
| `apis`            | `/search-api/omni-search`                                                             | search                                                                                                                | 1 min      |
| `groups`          | `/v1/groups/{id}`, `/v2/groups`                                                       | community and its date                                                                                                | 5 min, 1 h |
| `groups`          | `/v1/groups/{id}/roles`                                                               | ranks of a community                                                                                                  | 5 min      |
| `groups`          | `/v1/groups/search/lookup`                                                            | communities by name                                                                                                   | 1 min      |
| `thumbnails`      | `/v1/batch` (POST)                                                                    | pictures, up to 100 at a time                                                                                         | 1 h        |
| `friends`         | `/v1/users/{id}/friends/count`, `followers/count`, `followings/count`                 | exact numbers on a profile, and people under the pointer                                                              | 5 min      |
| `friends`         | `/v1/user/following-exists` (POST) ✱                                                  | whether somebody follows you                                                                                          | –          |
| `avatar`          | `/v2/avatar/users/{id}/outfits`                                                       | the outfits that somebody saved                                                                                       | 5 min      |
| `avatar`          | `/v3/outfits/{id}/details`                                                            | what is in an outfit                                                                                                  | 5 min      |
| `catalog`         | `/v1/assets/{id}/bundles`                                                             | bundles that contain an item                                                                                          | 10 min     |
| `apis`            | `/transaction-records/v1/users/{id}/transaction-types` ✱                              | which kinds of transactions you have                                                                                  | 5 min      |
| `groups`          | `/v1/user/groups/pending` ✱                                                           | communities that have not answered you yet                                                                            | 1 min      |
| `avatar`          | `/v2/avatar/avatar` ✱                                                                 | what you wear, when the editor cannot say it                                                                          | –          |
| `trades`          | `/v1/trades/{kind}` ✱                                                                 | your trades, 25 at a time                                                                                             | 1 min      |
| `trades`          | `/v2/trades/{id}` ✱                                                                   | what was in one trade                                                                                                 | 1 h        |
| `catalog`         | `/v1/search/items/details`                                                            | items in the quick search                                                                                             | 1 min      |
| `games`           | `/v2/users/{id}/games`, `/v2/groups/{id}/gamesV2`                                     | the experiences of a creator that you hide; after that the newest 50 once a day, for up to three creators on one page | 1 h        |
| `www`             | `/upgrades/robux`                                                                     | what Roblox asks for Robux, for _Real money_, once a day; an hour after a failure                                     | –          |
| `apis`            | `/private-servers-api-v2/v2/users/{id}/private-servers` ✱                             | your private servers, when you look at them in your inventory                                                         | 1 min      |
| `notifications`   | `/v2/stream-notifications/get-recent` ✱                                               | what kind each notification is, when you open the bell                                                                | –          |
| `privatemessages` | `/v1/messages` ✱                                                                      | your inbox, while you search it                                                                                       | 30 s       |
| `inventory`       | `/v2/assets/{id}/owners` ✱                                                            | owners of a limited item                                                                                              | 5 min      |

✱ Needs an account. The POST requests carry a question that is too long for an
address; they change nothing. What you press in the panel of the avatar editor is
saved by Roblox's own editor, with its own requests.

## Rules for requests

They are enforced in one place, [`src/core/http.ts`](../src/core/http.ts):

- Only `https://<name>.roblox.com`. Anything else is refused before it is sent,
  and an answer that points to another address is not followed.
- At most six requests to one service at a time.
- The same question is asked once, however many features want the answer. A
  question that nobody waits for any more is not asked at all.
- When Roblox says "too many requests", the whole service rests for as long as
  Roblox asks, up to 30 seconds. After two more tries the feature shows a
  message with a button.
- Answers live in the memory of the page and are gone when you close it.
