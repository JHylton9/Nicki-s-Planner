# Nicki's Planner

A light planner for projects and everyday life. Tasks, projects, events and imported calendars sit in one place and link to each other. It is a React, TypeScript and Tailwind website on Vercel, with Convex for accounts and storage.

> **Live at https://planner-nu-amber.vercel.app.** Anyone with the address can create an account. Each account has its own private planner.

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
- **It works offline once it has been opened,** including after closing and reopening it. Edits are kept on the device and sent later. If two devices change the same item, you choose which version to keep.
- **Changes appear on your other devices by themselves,** usually within a second or so.

### Accounts

- Choose a username and a password of at least 10 characters. No email is needed.
- You get a **recovery code** when you sign up. It is the only way to reset a forgotten password yourself, so keep it somewhere private. It works once, then you get a new one.
- The Account screen has sign out, change password, new recovery code and delete account.

### On your phone

- **iPhone:** in Safari, tap Share, then Add to Home Screen.
- **Android:** open the browser's menu, then Add to Home screen or Install.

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

There is nothing to set up. The first run downloads a local Convex server, which keeps its data in `.convex/` and cannot reach the real planner. Create any account you like there.

| Command | Purpose |
| --- | --- |
| `npm run build` | Check types and build to `dist/` |
| `npm test` | Unit tests, including the server functions |
| `npm run test:e2e` | Browser tests against the built site (first time: `npx playwright install chromium`). Stop `npm run dev` first |

## Hosting

Every push to `main` on GitHub updates the live site. The Vercel build publishes the server functions to Convex, then the website.

To set up a new copy:

1. Create a project in the [Convex dashboard](https://dashboard.convex.dev) and copy a production deploy key from its settings.
2. Import the repository in Vercel. Add the key as `CONVEX_DEPLOY_KEY`, for **Production only**.
3. In [vercel.json](vercel.json), change both `joyous-mule-986` addresses to your own Convex address. The browser blocks any other database.
4. Deploy.

### Looking after it

| To do this | Do this |
| --- | --- |
| Stop new accounts | In the Convex dashboard, add the environment variable `SIGNUPS` with the value `closed`. Existing people are not affected |
| Help someone who lost their password and code | In the Convex dashboard, run `account:issueRecoveryCode` with `{"username": "their name"}`, and give them the code privately |
| Back up everything | `npx convex export --prod --path backup.zip` |
| Replace the deploy key | Make a new one in Convex, update it in Vercel, then delete the old one |
| Undo a bad update | Fix it and push. Vercel can also switch the website back, but not the Convex functions |

## Limits

- Each person has a separate planner. There is no shared planner.
- No live calendar sync and no reminders. Imports are by file.
- Changing a repeating event applies to one date or to all of them. There is no "this and later".
- Each account can hold 50 MB, roughly 60,000 tasks. Convex's free plan holds 0.5 GB in total.
- At most about 20 new accounts an hour, to stop misuse.
