# Nicki's Planner

A light planner for projects and everyday life. Tasks, projects, events and imported calendars sit in one place and link to each other. It is a React, TypeScript and Tailwind website that runs on Vercel, with Neon Postgres for storage.

> **Status: v0.1.0, not yet deployed.** Everything below works on a local computer. Sign-in against the real Vercel service and a real Neon database have not been tried yet.

## What it does

- **Today:** what is overdue, what to do today, what is blocked, the day's schedule and the week ahead.
- **Calendar:** month and week, with events and dated tasks together.
- **Projects:** areas of life hold projects, and projects hold tasks and sub-tasks, as a list or a board.
- **Timeline:** bars from start day to deadline, with arrows for tasks that wait for others.
- **Inbox:** anything not yet given a day or a project.
- **Calendars and data:** import a calendar, export your plans, save and restore a backup.

Some behaviour worth knowing:

- **Start day and deadline are separate.** Moving when you plan to do something never moves its deadline.
- **Tasks can wait for other tasks.** If a move causes a clash, the planner offers to move the later tasks too. It never moves them without asking.
- **Imports never delete.** You see what is new, changed or missing before saving. Importing the same calendar again updates it without making copies.
- **It works offline once it has been opened.** Edits are kept on the device and sent later. If two devices change the same item, you choose which version to keep.

### Adding a task by typing

| Type | Result |
| --- | --- |
| `Call movers tomorrow 3pm 45m` | Tomorrow at 3:00 PM, 45 minutes |
| `Quarterly report monday due in 10 days` | Starts Monday, with a deadline |
| `Pack the kitchen #house @home` | Goes in the project or area whose name starts that way |

Dates and times are read from the end of the text only. Shortcuts: `N` adds, `Ctrl K` searches, `Ctrl Z` undoes.

### Importing a calendar

Use an `.ics` file, or the `.zip` that Google Calendar gives you.

- **Google:** on a computer, Settings → Import & export → Export.
- **Apple (Mac):** File → Export → Export.
- **Outlook:** save or publish the calendar as an `.ics` file.

An import is a copy taken at that moment. To pick up later changes, export and import again.

## Run it on your computer

You need Node 24.

```powershell
npm install
npm run dev      # http://127.0.0.1:5173
```

There is nothing to set up: local use has its own database in `.local-db/` and a sign-in that skips Vercel. It cannot reach the real data.

| Command | Purpose |
| --- | --- |
| `npm run build` | Check types and build to `dist/` |
| `npm test` | Unit tests, including the server and database code |
| `npm run test:e2e` | Browser tests against the built site (first time: `npx playwright install chromium`) |
| `npm run db:migrate` | Show which database would be set up; add `-- --confirm-production` to do it |

## Put it on Vercel

Do these once, in this order. You need the Vercel command line (`npm i -g vercel`).

1. **Create the project.** Run `vercel link` in this folder, or import the GitHub repository in the Vercel dashboard. Note the site address, such as `https://your-planner.vercel.app`.

2. **Add the database.** Run:

   ```powershell
   vercel integration add neon --environment production
   ```

   Choose a Neon region close to the people using it, then set the project's function region (Settings → Functions) to the same place. This matters most for speed. The step also sets `DATABASE_URL`.

3. **Create the sign-in app.** In the Vercel dashboard, open your team's Settings → Apps → Create.
   - Authorization callback URL: `https://<your site address>/api/auth/callback`
   - Permissions: `openid`, `email` and `profile`
   - Generate a client secret and keep the page open for the next step.

4. **Add the settings** in Project → Settings → Environment Variables, for Production only:

   | Setting | Value |
   | --- | --- |
   | `DATABASE_URL` | Already added by step 2 |
   | `VERCEL_APP_CLIENT_ID` | From step 3 |
   | `VERCEL_APP_CLIENT_SECRET` | From step 3 |
   | `SESSION_SECRET` | At least 32 random characters. To make one: `node -e "console.log(crypto.randomBytes(32).toString('hex'))"` |
   | `ALLOWED_EMAILS` | Who may sign in, separated by commas. Use the email on each person's Vercel account |

5. **Create the tables.** This is safe to run again:

   ```powershell
   vercel env run -e production -- npm run db:migrate -- --confirm-production
   ```

   If Vercel will not share the database address with your computer, paste [db/schema.sql](db/schema.sql) into the Neon SQL editor and run it there.

6. **Deploy** with `vercel --prod`, open the site and sign in.

If the site says "Setup is not finished", it lists the settings that are missing. After changing a setting, deploy again.

## Limits

- Everyone who signs in needs a Vercel account with a verified email.
- Each person has a separate planner. There is no shared planner.
- No live calendar sync and no reminders. Imports are by file.
- Opening the site for the first time needs a connection, and so does reloading the page.
- Changing a repeating event applies to one date or to all of them. There is no "this and later".
