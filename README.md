<p align="center">
  <img src="docs/readme/header.svg" alt="Sjel Madani (سجل مدني): Arabic-first civil registry and employee directory search" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/mahmoudteirdev/sjel-madani"><img src="https://img.shields.io/badge/GitHub-sjel--madani-16365F?style=flat-square&logo=github&logoColor=white" alt="GitHub repository" /></a>
  <a href="https://sjel-madani.vercel.app"><img src="https://img.shields.io/badge/live%20demo-sign--in%20required-0E7A62?style=flat-square&logo=vercel&logoColor=white" alt="Live demo: sign-in required" /></a>
  <img src="https://img.shields.io/badge/React-19-1D4A83?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/PostgreSQL-Neon-1D4A83?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL on Neon" />
  <a href="https://github.com/mahmoudteirdev/sjel-madani/releases"><img src="https://img.shields.io/badge/Android%20app-preview%200.1.0-B45309?style=flat-square&logo=android&logoColor=white" alt="Android app: preview 0.1.0" /></a>
  <img src="https://img.shields.io/badge/license-All%20Rights%20Reserved-39414C?style=flat-square" alt="License: All Rights Reserved" />
</p>

<div dir="rtl">

**سجل مدني** أداة بحث في السجل المدني ودليل الموظفين، عربية أولًا (RTL)، للاستخدام المكتبي الرسمي.

- **بحث ذكي:** بالاسم من جزء إلى أربعة أجزاء أو برقم الهوية، ويتجاهل اختلاف الهمزات والتاء المربوطة والياء و«ابو / أبو».
- **بطاقة الشخص:** الهوية والعنوان وسكان المنزل وروابط العائلة.
- **صلاحيات:** ثلاثة أدوار، والخادم يفحص كل طلب.
- **سجل اطلاع:** كل بحث وفتح بطاقة ونسخ وطباعة وتصدير يُسجَّل باسم المستخدم.

</div>

> [!IMPORTANT]
> This repository and the live site contain **fictional data only**. No real registry data is included, and the data files are git-ignored.

---

## Table of Contents

- [Visual Preview 📸](#visual-preview)
- [System Architecture 🗺️](#system-architecture)
- [About The Project 👨‍💻](#about-the-project)
- [Tools, Tech Stack & Features Matrix 🧰](#tools-tech-stack--features-matrix)
- [Getting Started 🚀](#getting-started)
- [Security, Testing & Documentation 🛡️📄](#security-testing--documentation)
- [Status, License & GitHub Stats 📈](#status-license--github-stats)

---

<a id="visual-preview"></a>
## Visual Preview 📸

Real screenshots of the web app on fictional demo data. Screens that show people's records are left out on purpose.

| Home | Geographic explorer |
| :---: | :---: |
| <img src="docs/screenshots/desktop-home.png" alt="Home with the search bar" width="100%" /> | <img src="docs/screenshots/desktop-geo.png" alt="Geographic explorer: counts by governorate, area and neighbourhood" width="100%" /> |

| Sign-in | Dark theme |
| :---: | :---: |
| <img src="docs/screenshots/desktop-sign-in.png" alt="Sign-in screen" width="100%" /> | <img src="docs/screenshots/desktop-geo-dark.png" alt="Geographic explorer in the dark theme" width="100%" /> |

| Phone: sign-in | Phone: home | Phone: geographic explorer |
| :---: | :---: | :---: |
| <img src="docs/screenshots/mobile-sign-in.png" alt="Sign-in on a phone" width="240" /> | <img src="docs/screenshots/mobile-home.png" alt="Home on a phone" width="240" /> | <img src="docs/screenshots/mobile-geo.png" alt="Geographic explorer on a phone" width="240" /> |

---

<a id="system-architecture"></a>
## System Architecture 🗺️

```mermaid
flowchart LR
  Web["Web app<br/>React + Vite"] -->|"POST /api/*"| API
  Mobile["Android app<br/>Expo (in progress)"] -->|"POST /api/*"| API
  subgraph Vercel["Vercel (Frankfurt)"]
    API["One API gate<br/>session, role, limits, log"]
  end
  API -->|"role sjel_app"| App[("schema app<br/>accounts, sessions, access log")]
  API -->|"role sjel_reader, read only"| Reg[("schema registry<br/>people, employees")]
  subgraph Neon["Neon PostgreSQL (Frankfurt)"]
    App
    Reg
  end
  Index["SQLite index"] -->|"load-postgres"| Reg
```

> The sign-in and search flow, the database schema and the search rules are in [Technical Design](docs/TECHNICAL_DESIGN.md).

---

<a id="about-the-project"></a>
## About The Project 👨‍💻

```yaml
project:
  name: Sjel Madani (سجل مدني)
  author: Mahmoud Teir
  github: https://github.com/mahmoudteirdev/sjel-madani
  purpose: >
    Lets authorised office staff find a person in a civil registry or an
    employee directory quickly, in Arabic, while every lookup is limited by
    role and written to an access log.

architecture:
  web: React 19 + TypeScript + Vite
  mobile: Expo 57 + React Native + NativeWind (in progress)
  api: one TypeScript handler on Vercel Functions
  database: PostgreSQL on Neon + Drizzle ORM
  auth: Better Auth (username and password, no public sign-up)

key_capabilities:
  - Smart Arabic name matching, exact matching and "did you mean" suggestions
  - Person card with address, household and inferred family links
  - Employee directory linked to registry records
  - Bulk search from a pasted list or a CSV / XLSX file
  - Geographic explorer, duplicate detection and side-by-side comparison
  - Excel / CSV export and A4 printing, with IDs masked by default
  - Privacy mode, light and dark themes, phone layout and keyboard use
```

---

<a id="tools-tech-stack--features-matrix"></a>
## Tools, Tech Stack & Features Matrix 🧰

<p>
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/typescript/typescript-original.svg" alt="TypeScript" title="TypeScript" width="42" />&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/react/react-original.svg" alt="React" title="React" width="42" />&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/vitejs/vitejs-original.svg" alt="Vite" title="Vite" width="42" />&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/nodejs/nodejs-original.svg" alt="Node.js" title="Node.js" width="42" />&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/postgresql/postgresql-original.svg" alt="PostgreSQL" title="PostgreSQL" width="42" />&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/playwright/playwright-original.svg" alt="Playwright" title="Playwright" width="42" />&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/android/android-original.svg" alt="Android" title="Android" width="42" />
</p>

<p>
  <img src="https://img.shields.io/badge/Better%20Auth-1.7-16365F?style=flat-square" alt="Better Auth" />
  <img src="https://img.shields.io/badge/Drizzle%20ORM-0.45-16365F?style=flat-square" alt="Drizzle ORM" />
  <img src="https://img.shields.io/badge/Neon-Serverless%20Postgres-16365F?style=flat-square" alt="Neon" />
  <img src="https://img.shields.io/badge/Vercel-Functions-16365F?style=flat-square" alt="Vercel Functions" />
  <img src="https://img.shields.io/badge/Expo-57-16365F?style=flat-square" alt="Expo 57" />
</p>

### Repository Layout

| Path | What it holds |
|---|---|
| `web/src` | The web app: screens, design system, and the search and role rules it shares with the server and the mobile app |
| `web/server` | The API gate, accounts, access log, Postgres queries and migrations |
| `web/scripts` | Building the index, loading Postgres, setting up the database, the first admin, and the Vercel build |
| `web/e2e` | Playwright tests on the fictional demo server |
| `mobile` | The Expo app |
| `docs` | [Technical Design](docs/TECHNICAL_DESIGN.md), header and screenshots |

### Features and Access

| Screen | Purpose | Access |
|---|---|---|
| Sign-in | Username and password | `Public` |
| Home, citizens search, person card, geographic explorer | Find a person and open the record | `Authenticated` |
| Household and family links | People at the same address, inferred relatives | `Clerk`, `Admin` |
| Employees, bulk search, export | Directory, ID lists, Excel and CSV files | `HR`, `Admin` |
| Duplicates, metrics | Suspected duplicate records, usage figures | `Admin` |
| Administration | Users, roles, access log, alerts | `Admin` |

---

<a id="getting-started"></a>
## Getting Started 🚀

### Prerequisites

- Node.js 26 and npm
- Google Chrome, for the browser tests
- A PostgreSQL 18 database (for example Neon), only if you want more than the demo
- JDK 21 and the Android SDK, only for the mobile app

### Clone and Run the Demo

The demo runs on an in-memory database with fictional people. It needs no account, key or `.env` file.

```bash
git clone https://github.com/mahmoudteirdev/sjel-madani.git
cd sjel-madani/web
npm install
npm run build-demo-index
npm run dev
```

The demo sign-ins are in [`web/server/demo-accounts.ts`](web/server/demo-accounts.ts).

### Run on Your Own PostgreSQL

Copy [`web/.env.example`](web/.env.example) to `web/.env.local` and set `DIRECT_URL`, then:

```bash
npm run load-postgres -- ../demo-index.sqlite   # fills the "registry" schema
npm run setup-db                                # accounts, limited roles, the other variables
npm run create-admin                            # asks for the first admin's details
npm run dev -- --mode neon
```

| Variable | Purpose | Set by |
|---|---|---|
| `DIRECT_URL` | Owner link for migrations and loading; never on the published site | You |
| `DATABASE_URL` | Accounts, sessions and access log | `setup-db` |
| `REGISTRY_URL` | The registry, read only | `setup-db` |
| `AUTH_SECRET` | Signs sessions | `setup-db` |
| `LOG_KEY` | Keys the ID hashes in the access log; must never change | `setup-db` |

### Verify and Build

```bash
npm run lint
npm test            # unit, API and Postgres query tests
npm run e2e         # Playwright, on the demo server
npm run build       # typecheck and production build
```

### Mobile App

A signed preview APK for Android 7 and later is on the [Releases page](https://github.com/mahmoudteirdev/sjel-madani/releases). GitHub Actions builds and signs it from [`android-release.yml`](.github/workflows/android-release.yml) when a tag such as `android-v0.1.0` is pushed. To build it yourself:

The app takes its search rules, role rules and colours straight from `web/src`, and signs in to the live site.

```bash
cd mobile
npm install
npx expo run:android
```

---

<a id="security-testing--documentation"></a>
## Security, Testing & Documentation 🛡️📄

- **Access:** no public sign-up. Every request is checked on the server for a session, a role and valid input.
- **Sign-in limits:** 5 wrong passwords lock the username for 15 minutes; 30 from one address block that address for up to 15.
- **Sessions:** end after an hour without use and after 12 hours at most, in a `Secure`, `HttpOnly`, `SameSite=Strict` cookie.
- **Access log:** written before the data is sent. The app's database role can add and read entries, but not change them. Kept for 365 days, with IDs masked.
- **Unusual activity:** opening more than 40 different records in an hour locks the account and alerts the admin. Records sent per hour and per day are limited by role.
- **Database:** two limited roles, one of them read-only on the registry.
- **Headers:** a strict Content Security Policy, no referrer, and no search-engine indexing.

**Tests:** Vitest covers search, accounts, limits and SQL queries, including attempts to get around them. Playwright covers the screens on desktop and phone sizes, with axe accessibility checks.

**Documentation:** [Technical Design](docs/TECHNICAL_DESIGN.md)

---

<a id="status-license--github-stats"></a>
## Status, License & GitHub Stats 📈

- **Web app and API:** working, published with fictional data.
- **Android app:** early preview with sign-in and citizens search. It has not been tested on a phone yet.
- **License:** All Rights Reserved © Mahmoud Teir. The bundled IBM Plex Sans Arabic and JetBrains Mono fonts are under the SIL Open Font License 1.1.

<p align="center">
  <img src="https://github-readme-stats.vercel.app/api?username=mahmoudteirdev&show_icons=true&hide_border=true" alt="GitHub stats of mahmoudteirdev" />
</p>
