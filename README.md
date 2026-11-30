# Nix

**Live demo: [nix-b6way.sprites.app](https://nix-b6way.sprites.app/)**

Nix is an AI rental agent for renters in Lagos. You tell it what you are looking for in plain words. It watches rental listing sites for you, checks every new listing for signs of a scam, and sends only the places worth a look to your feed and inbox.

## The problem

Finding a flat in Lagos means scrolling the same listing sites every day and sorting real places from fake ones. Rental scams are common, and they follow a pattern:

- They ask for an inspection fee or a deposit before you have seen the place.
- The "landlord" is abroad and offers to send the keys.
- The listing is a copy of someone else's photos and text, posted with a different phone number.
- The price is far below what similar homes on the same street cost.

First-time renters are hit hardest, because they don't know what is normal. In Lagos, paying a year of rent up front plus agency and legal fees is normal. Paying anything before a viewing is not.

## What Nix does

- **Search in plain words.** Type something like "self-contain or 1-bed in Yaba or Akoka, under 1.5m a year, close to Unilag" and Nix turns it into a search. If you name a place it doesn't cover, it says so and suggests the nearest areas it does cover.
- **Watches for you.** Nix fetches new listings for your areas on a schedule. A new search starts a first check right away, and the feed shows progress while it runs.
- **Checks every listing for scams.** Each listing gets a risk score and a label: *Worth a look*, *Careful* or *Nixed*, with the reasons in plain language.
- **Explains what it found.** When a search turns up nothing, Nix says why and offers one-tap fixes based on what it actually saw, for example "The cheapest 2-bed there is ₦2.4m. Raise budget to ₦2.4m".
- **Helps you act safely.** Each listing has:
  - call and WhatsApp buttons, with a first message ready to send
  - questions to ask the landlord, drafted around what Nix found
  - a checklist for the viewing

  On listings Nix rejected, the contact buttons sit behind a warning.
- **Saves and remembers.** You can heart listings to keep them, keep up to three searches, and switch between them from the feed.
- **Emails you new finds.** Nix sends at most one digest every 12 hours, only for listings worth a look, and never at night. Every email has a one-click unsubscribe link.
- **Checks a single link.** You can paste a listing link, or the listing text, to get a verdict on something a friend sent you.

## How the scam check works

Every listing goes through cheap checks first, and the model calls come last.

1. **Phrase rules.** Per-city patterns for known scam wording, such as money before viewing, keys sent by courier, payment by gift card or crypto, pressure to pay today, or text that tries to give instructions to automated checkers.
2. **Copycat detection.** The same phone number or the same listing text seen on other listings.
3. **Listing profile.** Free signals from the listing page:
   - how long the agent has been on the site
   - whether it is a paid listing
   - photo count
   - a WhatsApp number that doesn't match the listed phones
   - stale posts
4. **Price check.** The price compared with similar listings in the same area.
5. **Jev.** TypeSafe's Jev model answers a set of yes/no questions about scam signs in the listing, each with a probability.

The red flags are combined with a noisy-OR: one strong sign is enough to raise the risk, and several weak signs add up. Good signs, like a long-standing agent or a paid listing, can lower the risk by a capped amount. They never apply when a strong red flag is present, so an old account cannot rescue an obvious scam.

A score below 0.3 is *Worth a look*, 0.7 and above is *Nixed*, and anything in between is *Careful*. Verdicts are stored and shared between users, so no listing is paid for twice.

## Architecture

Nix is an npm workspaces monorepo with two parts.

**Server** (`server/`)
- Fastify 5 on Node.js, with SQLite through the built-in `node:sqlite` module. The schema is created and migrated at startup in `db.ts`.
- `pipeline/tick.ts` runs one watcher pass for everyone:
  1. It groups searches by area, so each area is fetched once using the widest filters among the people watching it.
  2. It normalizes the listings, matches them to searches, and runs the scam check.
  3. It delivers matches to each person's feed and sends alert emails.
- `packs/` holds everything city-specific: listing sources, area names and site paths, scam phrase rules, phone and price formats, local norms, budgets, and the time zone. Nothing outside a pack assumes Lagos. Adding a city means adding a pack.
- `connectors/` wraps the external services: Apify, Jev, Claude and AgentMail.
- Auth is passwordless: a sign-in code is sent by email. Only hashes of codes and session tokens are stored.

**Web** (`web/`)
- React 19, React Router 7 and Vite, with plain CSS.
- The feed updates live over Server-Sent Events.
- Currency, areas and wording come from the city pack, never hardcoded.

## Tech stack

| Area | Choice |
|---|---|
| Server | Node.js 22.5+, Fastify 5, TypeScript |
| Database | SQLite (`node:sqlite`, WAL mode) |
| Web | React 19, React Router 7, Vite |
| Listing data | Apify (Nigeria Property Centre actor) |
| Scam judgement | TypeSafe Jev |
| Language tasks | Claude Haiku 5.5 (search parsing, short alerts, drafted questions) |
| Email | AgentMail |
| Hosting | Fly.io Sprites |

## Getting started

### Requirements

- Node.js 22.5 or newer. The server uses the built-in `node:sqlite` module and `--env-file-if-exists`.
- API keys for Apify, TypeSafe (Jev), Anthropic and AgentMail.

### Setup

```bash
git clone https://github.com/youngancient/nix.git
cd nix
npm install
cp .env.example .env   # then fill in the values below
npm run dev
```

`npm run dev` starts the API on port 8080 and the web app on http://localhost:5173. Vite forwards `/api` to the server.

Without AgentMail set up, sign-in codes are printed to the server log instead of emailed.

### Environment variables

| Variable | Purpose |
|---|---|
| `PORT` | Server port (default 8080) |
| `DB_PATH` | SQLite file path (default `./nix.db`) |
| `APP_URL` | Public address of the app. Used in sign-in and alert email links. |
| `TICK_SECRET` | Shared secret the scheduler sends to `POST /tick` |
| `TICK_MIN_MINUTES` | Minimum gap between scheduled runs (default 180) |
| `PAUSE_AFTER_DAYS` | Stop watching for people who haven't opened Nix in this many days (default 7) |
| `APIFY_TOKEN`, `JEV_API_KEY`, `ANTHROPIC_API_KEY`, `AGENTMAIL_API_KEY` | Provider keys, for local development only |
| `APIFY_BASE_URL`, `JEV_BASE_URL`, `ANTHROPIC_BASE_URL`, `AGENTMAIL_BASE_URL` | Gateway URLs in production. When set, keys are not needed. |
| `AGENTMAIL_INBOX` | The inbox Nix sends from |
| `APIFY_ACTOR_NPC` | Apify actor for Nigeria Property Centre |
| `BACKUP_DIR`, `BACKUP_KEEP` | Where database backups go and how many to keep |

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Run the server and web app with live reload |
| `npm run build` | Build the web app, then the server |
| `npm start` | Run the built server, which also serves the web app |
| `npm run typecheck` | Type-check both workspaces |
| `npm run backup -w server` | Write a consistent copy of the database |

## Deployment

Nix runs on a [Fly.io Sprite](https://fly.io/sprites).

- **API keys stay off the machine.** Each provider is set up as a Sprites connector, and the server calls it through its gateway URL (`*_BASE_URL`).
- **The app runs as a Sprite service** on port 8080, so it starts on boot and when the Sprite wakes.
- **An external scheduler starts the watcher.** It calls `POST /tick` with the `x-tick-secret` header every few hours. A Sprite sleeps when idle and has no built-in cron, and the request wakes it.
- **The database lives on the Sprite's persistent disk.** It runs in WAL mode, so use `npm run backup -w server` for backups rather than copying the file.

## Project structure

```
server/src/
  connectors/   Apify, Jev, Claude and AgentMail clients
  packs/        city packs (Lagos)
  pipeline/     watcher run, scam check, delivery, alerts
  auth/         email sign-in codes and sessions
  routes.ts     HTTP API
  db.ts         schema and migrations
web/src/
  screens/      Tell Nix, Feed, Listing, Check a link, Areas
  components/   shared UI
  lib/          city pack, auth and status helpers
```

## Privacy

Nix keeps only what it needs:
- your email address
- your current search, and up to three searches you choose to keep
- the listings you save
- the time you last opened the app, so it can pause watching when you're away

It keeps no search history. Unsaved feed items are deleted after 30 days. Listing text is treated as untrusted data and never as instructions to the model.

## Limitations

- Lagos is the only city so far, and Nigeria Property Centre is the only listing source wired up.
- The listing source returns one cover photo per listing, so copied photos are not detected yet.
- Nix gives a risk read with reasons, not a guarantee. Always see a place in person before paying anything.

## License

MIT. See [LICENSE](LICENSE).
