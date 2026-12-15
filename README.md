# jomavobo site

Astro site for tools, games, mods and the devlog. Static pages, a few server routes on Vercel, SQLite (libSQL) for downloads and feedback.

## Run locally

```bash
npm install
npm run db:migrate   # creates ./local.db
npm run dev          # http://localhost:4321
```

## Content

- `src/content/projects/*.md`: one file per project. Frontmatter: `title`, `category` (tools, games, mods, simulations), `summary`, `url` (opens in browser), `spine` and `ink` (book colors), `order`, `stack`, `releases`.
- A release becomes downloadable as soon as it has a `file` (absolute URL or a path under `public/`).
- `src/content/log/*.md`: devlog posts, optional `project` links a post to a book's history.

Everything (picker, shelf, book pages, update feed, RSS) reads from these files.

## Routes

| Route | What |
| --- | --- |
| `/api/projects/index.json` | All projects, static |
| `/api/projects/<id>/latest.json` | Update feed for mods and apps, static |
| `/api/projects/<id>/stats.json` | Download counts per version |
| `/download/<id>/<version>` | Counts the download, redirects to the file |
| `POST /api/feedback` | Bug reports, ideas, messages (rate limited, honeypot) |
| `GET /api/feedback?key=ADMIN_KEY` | Read feedback |
| `/rss.xml` | Devlog feed |

## Database

`src/lib/db.ts` is the only database entry point. Without `TURSO_DATABASE_URL` it uses `./local.db`. On Vercel a file database does not persist, so production needs Turso:

```
TURSO_DATABASE_URL=libsql://...
TURSO_AUTH_TOKEN=...
ADMIN_KEY=...
```

Migrations live in `db/migrations/*.sql` and run before every build (`npm run build`).

## Motion

`src/scripts/motion.ts` holds the shared frame loop, springs, pointer tracking and visibility gating. `src/scripts/store.ts` holds the selected category, shared by the picker and the shelf and mirrored in `?shelf=`.

## Shelf room editor

Open the site with `?edit` and enter `ADMIN_KEY`. Objects (built-in pieces or uploaded `.glb` models) can be added, moved (W), rotated (E), scaled (R), duplicated and deleted, then saved (Ctrl S).

- Positions are stored in Turso (`room_objects`, migration `002_room.sql`). Until the room is saved once, the default decoration is shown.
- Uploaded models go to Vercel Blob. Production needs a Blob store connected to the project, which sets `BLOB_READ_WRITE_TOKEN`.
- `src/scripts/room/objects.ts` is the single object system: built-ins and models share one spec (`src`, position, rotation, scale).
