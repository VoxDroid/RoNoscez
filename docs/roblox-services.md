# Roblox services

Everything that RoNoscez asks Roblox for. All of it only reads. The addresses
are the ones the website itself uses; most are not documented, so every answer
is checked before use and a change by Roblox leads to a clear message instead of
wrong numbers. The code is in [`src/api`](../src/api).

| Service      | Path                                                                                  | Used for                                                                                     | Kept for   |
| ------------ | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------- |
| `apis`       | `/universes/v1/places/{id}/universe`                                                  | which experience a place belongs to                                                          | 1 h        |
| `games`      | `/v1/games?universeIds=`                                                              | numbers and dates, up to 50 at a time                                                        | 1 min      |
| `games`      | `/v1/games/votes?universeIds=`                                                        | rating, up to 50 at a time                                                                   | 1 min      |
| `games`      | `/v1/games/{place}/servers/Public`                                                    | servers by number of players                                                                 | 15 s       |
| `games`      | `/v2/games/{place}/servers/Public?orderBy=BestLatency` ✱                              | the closest servers                                                                          | 15 s       |
| `games`      | `/v2/groups/{id}/games`                                                               | experiences of a community                                                                   | 5 min      |
| `develop`    | `/v2/universes/{id}/places`                                                           | places                                                                                       | 10 min     |
| `badges`     | `/v1/universes/{id}/badges`                                                           | badges                                                                                       | 10 min     |
| `badges`     | `/v1/users/{id}/badges/awarded-dates` ✱                                               | when you won them                                                                            | 5 min      |
| `apis`       | `/game-passes/v1/universes/{id}/game-passes`                                          | passes                                                                                       | 5 min      |
| `users`      | `/v1/users/{id}`                                                                      | join date and names                                                                          | 10 min     |
| `users`      | `/v1/users` (POST)                                                                    | names of many people at once                                                                 | –          |
| `users`      | `/v1/usernames/users` (POST)                                                          | a person by name                                                                             | –          |
| `friends`    | `/v1/users/{id}/friends/find` ✱                                                       | your friends list                                                                            | 1 min      |
| `friends`    | `/v1/users/{id}/friends/online` ✱                                                     | who is online now, asked every 2 min                                                         | –          |
| `friends`    | `/v1/users/{id}/friends/statuses` ✱                                                   | whether somebody is a friend                                                                 | 1 min      |
| `friends`    | `/v1/users/{id}/friendsWhoPlayed` ✱                                                   | friends who played an experience                                                             | 5 min      |
| `inventory`  | `/v1/users/{id}/assets/collectibles`                                                  | limited items                                                                                | 5 min      |
| `avatar`     | `/v2/avatar/users/{id}/avatar`                                                        | the current outfit                                                                           | 5 min      |
| `apis`       | `/profile-insights-api/v1/multiProfileInsights` (POST) ✱                              | mutual friends, since when you are friends, how old an account is; up to 50 people at a time | 5 min      |
| `groups`     | `/v2/users/{id}/groups/roles`                                                         | communities in common, your role and rank, friends in a community                            | 5 min      |
| `inventory`  | `/v1/users/{id}/items/{type}/{id}/is-owned`                                           | friends who own an item                                                                      | 10 min     |
| `inventory`  | `/v1/users/{id}/categories`                                                           | which lists an inventory has                                                                 | 1 h        |
| `inventory`  | `/v2/users/{id}/inventory/{type}`                                                     | inventory search                                                                             | 5 min      |
| `badges`     | `/v1/badges/{id}`                                                                     | one badge                                                                                    | 1 min      |
| `apis`       | `/developer-products/v2/universes/{id}/developerproducts`                             | products sold inside                                                                         | 5 min      |
| `apis`       | `/parental-controls-api/v1/parental-controls/get-top-weekly-screentime-by-universe` ✱ | your week                                                                                    | 5 min      |
| `catalog`    | `/v1/catalog/items/{id}/details`                                                      | one item                                                                                     | 1 min      |
| `catalog`    | `/v1/catalog/items/details` (POST)                                                    | many items                                                                                   | –          |
| `economy`    | `/v2/assets/{id}/details`                                                             | when an item was updated                                                                     | 1 h        |
| `economy`    | `/v1/users/{id}/currency` ✱                                                           | your balance                                                                                 | 1 min      |
| `apis`       | `/marketplace-sales/v1/item/{id}/resale-data`                                         | price history                                                                                | 10 min     |
| `apis`       | `/transaction-records/v1/users/{id}/transactions` ✱                                   | your purchases                                                                               | 5 min      |
| `apis`       | `/search-api/omni-search`                                                             | search                                                                                       | 1 min      |
| `groups`     | `/v1/groups/{id}`, `/v2/groups`                                                       | community and its date                                                                       | 5 min, 1 h |
| `groups`     | `/v1/groups/{id}/roles`                                                               | ranks of a community                                                                         | 5 min      |
| `groups`     | `/v1/groups/search/lookup`                                                            | communities by name                                                                          | 1 min      |
| `thumbnails` | `/v1/batch` (POST)                                                                    | pictures, up to 100 at a time                                                                | 1 h        |

✱ Needs an account. The POST requests carry a question that is too long for an
address; they change nothing either.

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
