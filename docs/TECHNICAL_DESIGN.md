# Technical Design

How Sjel Madani works: the parts, the main flow, the data, and the rules behind search and access.
Back to the [README](../README.md).

## Parts

```mermaid
flowchart LR
  Web["Web app"] --> API["createApi()<br/>web/server/api.ts"]
  Mobile["Android app"] --> API
  API --> Auth["Better Auth<br/>accounts.ts"]
  API --> Log["Access log and limits<br/>log.ts"]
  API --> Query["Registry queries<br/>query.ts"]
  Auth --> App[("schema app")]
  Log --> App
  Query --> Registry[("schema registry")]
```

- **One gate.** Every request is `POST /api/<name>` with JSON. One table in `api.ts` says which permission each request needs, so no endpoint can skip the check.
- **Three ways to run it.** `vercel.ts` runs the gate on Vercel, `local.ts` runs it beside Vite, and `demo.ts` gives it an in-memory Postgres (PGlite) with fictional people for the demo and the tests.
- **Shared rules.** `web/src/search` and `web/src/auth` hold plain functions used by the web app, the server and the mobile app, so all of them agree on what a search means and what a role may do.

## Sign-in and Search

```mermaid
sequenceDiagram
  actor U as User
  participant C as App
  participant G as API gate
  participant A as schema app
  participant R as schema registry
  U->>C: username and password
  C->>G: POST /api/login
  G->>A: count the try (name and address)
  alt wrong or locked
    G-->>C: tries left, or the lock and its reason
  else correct
    G->>A: new session
    G-->>C: user and session cookie
  end
  U->>C: name or ID
  C->>G: POST /api/find
  G->>A: session, role, lock
  G->>R: matching records (read only)
  G->>A: add to the records sent, write the log
  alt over a limit, or the log cannot be written
    G-->>C: refused, no records
  else
    G-->>C: records
  end
```

## Access

| Permission | Clerk | HR | Admin |
|---|:---:|:---:|:---:|
| Search citizens, open a card, print one card | ✓ | ✓ | ✓ |
| Household and family links | ✓ | | ✓ |
| Employees directory and bulk search | | ✓ | ✓ |
| Records in one export | none | 500 | 50,000 |
| Users, access log, duplicates, metrics | | | ✓ |
| Records sent per hour / 24 hours | 5,000 / 20,000 | 15,000 / 40,000 | 100,000 / 200,000 |

Opening more than 40 different records in an hour raises an alert and locks the account. Admins get the alert only.

## Database

Two schemas in one database. `registry` is replaced whenever the data is loaded; `app` is kept.

```mermaid
erDiagram
  user ||--o{ session : has
  user ||--o{ account : "signs in with"
  user ||--o{ usage : "records sent by hour"
  user {
    text id PK
    text username UK
    text role "clerk, hr or admin"
    boolean must_change
    text locked_reason
  }
  session {
    text id PK
    text user_id FK
    text token UK
    timestamptz expires_at
  }
  account {
    text id PK
    text user_id FK
    text password "scrypt hash"
  }
  usage {
    text user_id PK
    timestamptz hour PK
    int rows
  }
  login_attempt {
    text username PK "a name or an address"
    int failed
    timestamptz locked_until
  }
  log {
    bigint seq PK
    text user_id "no link: outlives the account"
    text action
    text id_mask
    text id_hash "keyed with LOG_KEY"
    text alert
  }
```

```mermaid
erDiagram
  govs ||--o{ people : "gov"
  areas ||--o{ people : "area"
  people |o--o{ employees : "person"
  people ||--o{ dup_pairs : "suspected pairs"
  people {
    int rid PK
    text id
    text first
    text father
    text grand
    text family
    text dob
    int_array toks "the words of the name"
  }
  employees {
    int rid PK
    text eid
    text workplace
    int person "people.rid"
    text link
  }
  vocab {
    int mode PK "smart or exact"
    text tok PK
    int id UK
  }
  tok_counts {
    int tok
    int gov
    int n
  }
  dup_pairs {
    int a PK
    int b PK
    int level
  }
```

The relations of the `registry` schema are kept by the loader, not by foreign keys.

## Search

1. `normalize()` treats أ إ آ as ا, ى as ي, ة as ه, ؤ as و and ئ as ي, removes diacritics, and joins prefixes such as «ابو» and «عبد» to the next word. The same function is used when loading and when searching.
2. Each distinct word has a number in `vocab`, and each person keeps the numbers of their name in `toks`. A search finds the people who have all the words, in any order.
3. `tok_counts` holds how many people have a word in each governorate, so very common names do not have to be counted on every search.
4. Five to ten digits are read as the start of an ID.
5. With no result, words that are not in the vocabulary are corrected by one letter, and the suggestion is offered only if it finds someone.

`query.test.ts` runs the same requests on the original SQLite index and on Postgres and expects identical answers.

## Publishing

`npm run build-vercel` builds the pages and bundles the API into one function in Vercel's Build Output format, so no source file, data file or secret is uploaded. Publishing is a manual step. The published function has the two limited database links, `AUTH_SECRET` and `LOG_KEY`, and never the owner's link.
