import { expect, test as base, type Browser, type Page } from '@playwright/test';

const test = base.extend<{ who: string }>({
  who: async ({}, use, info) => use(`${info.testId}-${info.retry}`),
  page: async ({ page, who }, use) => {
    const problems: string[] = [];
    page.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|WebSocket/.test(m.text()) && problems.push(m.text()));
    page.on('pageerror', (e) => problems.push(e.message));
    await signUp(page, who);
    await page.getByRole('button', { name: 'I have saved it' }).click();
    await expect(page.getByRole('navigation').first()).toBeVisible();
    await use(page);
    expect(problems).toEqual([]);
  },
});

const PASSWORD = 'correct horse battery';
const signUp = async (page: Page, who: string, password = PASSWORD) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Username').fill(who);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Keep this recovery code' })).toBeVisible();
  return (await page.getByLabel('Recovery code').textContent())!;
};
const signIn = async (page: Page, who: string, password = PASSWORD) => {
  await page.getByLabel('Username').fill(who);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
};
const day = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const add = async (page: Page, text: string, kind?: 'Event') => {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  if (kind) await page.getByRole('radio', { name: kind }).click();
  await page.getByLabel('What do you want to add?').fill(text);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
};
const saved = (page: Page) => expect(page.getByText('Saved', { exact: true })).toBeVisible();
const nav = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name, exact: true }).click();
const row = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title }).first();
const panel = (page: Page) => page.getByRole('dialog', { name: 'Task' });
const secondDevice = async (browser: Browser, who: string) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await signIn(page, who);
  await expect(page.getByRole('navigation').first()).toBeVisible();
  return page;
};
const ics = (...events: Array<{ uid: string; title: string; start: string; more?: string }>) => ({
  name: 'Family.ics', mimeType: 'text/calendar',
  buffer: Buffer.from(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//T//EN', 'X-WR-CALNAME:Family', ...events.flatMap((e) => ['BEGIN:VEVENT', `UID:${e.uid}`, `DTSTART;VALUE=DATE:${e.start.replaceAll('-', '')}`, `SUMMARY:${e.title}`, ...(e.more ? [e.more] : []), 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n')),
});

test('a new account gets a recovery code, which brings it back when the password is forgotten', async ({ browser, who }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await signIn(page, who);
  await expect(page.getByRole('alert')).toHaveText('That username and password do not match.');
  const code = await signUp(page, who);
  await page.getByRole('button', { name: 'I have saved it' }).click();
  await add(page, 'Keep me today');
  await saved(page);

  const other = await (await browser.newContext()).newPage();
  await other.goto('/');
  await other.getByRole('button', { name: 'Forgot your password?' }).click();
  await other.getByLabel('Username').fill(who);
  await other.getByLabel('Recovery code').fill(code.toLowerCase());
  await other.getByLabel('New password', { exact: true }).fill('a different long one');
  await other.getByRole('button', { name: 'Change password' }).click();
  await expect(other.getByLabel('Recovery code')).not.toHaveText(code);
  await other.getByRole('button', { name: 'I have saved it' }).click();
  await expect(row(other, 'Keep me')).toBeVisible();
  // The device that was already signed in is signed out at once.
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('a weak password or a taken name is explained and no account is made', async ({ page, browser, who }) => {
  await expect(page.getByRole('navigation').first()).toBeVisible();
  const other = await (await browser.newContext()).newPage();
  await other.goto('/');
  await other.getByRole('button', { name: 'Create an account' }).click();
  await other.getByLabel('Username').fill(who.toUpperCase());
  await other.getByLabel('Password', { exact: true }).fill('password1234');
  await other.getByRole('button', { name: 'Create account' }).click();
  await expect(other.getByRole('alert')).toContainText('Choose another');
  await other.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await other.getByRole('button', { name: 'Create account' }).click();
  await expect(other.getByRole('alert')).toContainText('taken');
});

test('the password can be changed and the account deleted', async ({ page, browser, who }) => {
  await add(page, 'Mine today');
  await saved(page);
  await nav(page, 'Account');
  await page.getByLabel('Current password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('New password', { exact: true }).fill('a different long one');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Password changed')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(page, who, 'a different long one');
  await expect(row(page, 'Mine')).toBeVisible();
  await nav(page, 'Account');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.getByLabel('Your password', { exact: true }).last().fill('not my password');
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.getByRole('alert')).toContainText('not your current password');
  await page.getByLabel('Your password', { exact: true }).last().fill('a different long one');
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => /planner.user|JWT|Refresh/.test(k)))).toEqual([]);
  const again = await (await browser.newContext()).newPage();
  await again.goto('/');
  await signIn(again, who, 'a different long one');
  await expect(again.getByRole('alert')).toBeVisible();
});

test('the planner opens and works with no connection at all', async ({ page, context, browser, who }) => {
  await add(page, 'Saved earlier today');
  await saved(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then((r) => r.active));
  await page.reload();
  await expect(row(page, 'Saved earlier')).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(row(page, 'Saved earlier')).toBeVisible();
  await expect(page.getByText('Offline', { exact: true })).toBeVisible();
  await add(page, 'Written underground today');
  await page.reload();
  await expect(row(page, 'Written underground')).toBeVisible();
  await context.setOffline(false);
  await saved(page);
  await expect(row(await secondDevice(browser, who), 'Written underground')).toBeVisible();
});

test('a first task typed in plain words is saved and appears on another device', async ({ page, browser, who }) => {
  await page.getByRole('button', { name: 'Add five to start' }).click();
  await add(page, 'Call movers today 3pm 45m @home');
  await expect(row(page, 'Call movers')).toContainText('45 min');
  await expect(row(page, 'Call movers')).toContainText('Home');
  await saved(page);
  const phone = await secondDevice(browser, who);
  await expect(row(phone, 'Call movers')).toBeVisible();
  // Changes show on the other device by themselves.
  await add(phone, 'Added on the phone today');
  await expect(row(page, 'Added on the phone')).toBeVisible();
  await page.reload();
  await expect(row(page, 'Call movers')).toBeVisible();
});

test('a calendar file is previewed, saved, and updated in place the next time', async ({ page }) => {
  await nav(page, 'Calendars and data');
  await page.getByLabel('Calendar files').setInputFiles(ics({ uid: 'a', title: 'School play', start: day(0) }, { uid: 'b', title: 'Bin day', start: day(0), more: 'RRULE:FREQ=DAILY' }, { uid: 'c', title: 'Old plan', start: day(2) }));
  await expect(page.getByText('3New')).toBeVisible();
  await page.getByRole('button', { name: 'Save 3 changes' }).click();
  await expect(page.getByText('3 events · imported')).toBeVisible();

  await page.getByLabel('Calendar files').setInputFiles(ics({ uid: 'a', title: 'School play (new hall)', start: day(0) }, { uid: 'b', title: 'Bin day', start: day(0), more: 'RRULE:FREQ=DAILY' }));
  await expect(page.getByText('1Changed')).toBeVisible();
  await expect(page.getByText('1No longer in the file')).toBeVisible();
  await expect(page.getByText('1 event already up to date')).toBeVisible();
  await page.getByRole('button', { name: 'Save 2 changes' }).click();
  await expect(page.getByText('3 events · imported')).toBeVisible();

  await nav(page, 'Today');
  await expect(page.getByRole('button', { name: /School play \(new hall\)/ })).toBeVisible();
  await nav(page, 'Calendar');
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect.poll(() => page.getByRole('button', { name: 'Bin day' }).count()).toBeGreaterThan(27);
});

test('a file that is not a calendar is explained and nothing is saved', async ({ page }) => {
  await nav(page, 'Calendars and data');
  await page.getByLabel('Calendar files').setInputFiles({ name: 'photo.ics', mimeType: 'text/calendar', buffer: Buffer.from('hello') });
  await expect(page.getByText('photo.ics: This is not a calendar file (.ics).')).toBeVisible();
  await expect(page.getByText('No calendars yet')).toBeVisible();
});

test('moving a task offers to move the one that waits for it, and undo puts both back', async ({ page }) => {
  await add(page, 'Paint walls today');
  await add(page, 'Hang pictures tomorrow');
  await row(page, 'Hang pictures').getByRole('button').click();
  await page.getByLabel('Find a task that must finish first').fill('paint');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Waiting for 1 other task to finish.')).toBeVisible();
  await panel(page).getByRole('button', { name: 'Paint walls', exact: true }).click();
  await page.getByLabel('Start on').fill(day(5));
  await expect(page.getByRole('heading', { name: 'Move the tasks that follow?' })).toBeVisible();
  await page.getByRole('button', { name: 'Move 1 task' }).click();
  await panel(page).getByRole('button', { name: 'Hang pictures', exact: true }).click();
  await expect(page.getByLabel('Start on')).toHaveValue(day(5));
  await page.getByRole('button', { name: 'Undo' }).last().click();
  await expect(page.getByLabel('Start on')).toHaveValue(day(1));
});

test('linking a task to one that finishes later offers to move it', async ({ page }) => {
  await add(page, 'Sort garage today due in 4 days');
  await add(page, 'Hire van tomorrow');
  await row(page, 'Hire van').getByRole('button').click();
  await page.getByLabel('Find a task that must finish first').fill('garage');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Move 1 task' }).click();
  await expect(page.getByLabel('Start on')).toHaveValue(day(4));
  // The panel sits beside the page, so the main controls stay usable.
  await page.getByRole('button', { name: 'Add', exact: true }).click({ timeout: 2000 });
});

test('edits on two devices at once are never silently lost', async ({ page, browser, who }) => {
  await add(page, 'Shared task today');
  await saved(page);
  const other = await secondDevice(browser, who);
  await row(other, 'Shared task').getByRole('button').click();
  await row(page, 'Shared task').getByRole('button').click();
  // Cut off, so this device cannot hear about the other's change before making its own.
  await page.context().setOffline(true);
  await other.getByLabel('Title').fill('From the phone');
  await other.keyboard.press('Enter');
  await saved(other);
  await page.getByLabel('Title').fill('From the laptop');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Offline, 1 change to save')).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.getByText('“From the phone” was also changed on another device')).toBeVisible();
  await page.getByRole('button', { name: 'Use mine instead' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('From the laptop');
  await saved(page);
  await other.reload();
  await expect(row(other, 'From the laptop')).toBeVisible();
});

test('work done offline is kept and sent later', async ({ page, context, browser, who }) => {
  await add(page, 'Online task today');
  await saved(page);
  await context.setOffline(true);
  await add(page, 'Offline task today');
  await expect(page.getByText('Offline, 1 change to save')).toBeVisible();
  await context.setOffline(false);
  await saved(page);
  await expect(row(await secondDevice(browser, who), 'Offline task')).toBeVisible();
});

test('projects, sub-tasks and the board work together', async ({ page }) => {
  await nav(page, 'Projects');
  await page.getByRole('textbox', { name: 'New area' }).fill('Home');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'New project in Home' }).click();
  await page.getByRole('region', { name: 'Home' }).getByRole('textbox', { name: 'New project' }).fill('House move');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'House move' })).toBeVisible();
  await page.getByRole('textbox', { name: 'New task' }).fill('Pack');
  await page.keyboard.press('Enter');
  await row(page, 'Pack').getByRole('button').click();
  await page.getByRole('textbox', { name: 'New sub-task' }).fill('Buy boxes');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Close details' }).click();
  await expect(page.getByText('0 of 2 done')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Finish Buy boxes' }).click();
  await expect(page.getByText('1 of 2 done')).toBeVisible();
  await page.getByRole('radio', { name: 'Board' }).click();
  await page.getByRole('region', { name: 'To do' }).getByText('Pack').dragTo(page.getByRole('region', { name: 'In progress' }));
  await expect(page.getByRole('region', { name: 'In progress' }).getByText('Pack')).toBeVisible();
});

test('the inbox empties as things are filed, and search finds them by keyboard', async ({ page }) => {
  await nav(page, 'Inbox');
  await page.getByLabel('Add to inbox').fill('Renew passport');
  await page.keyboard.press('Enter');
  await row(page, 'Renew passport').getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByText('Your inbox is empty')).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Search' }).fill('passp');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Title')).toHaveValue('Renew passport');
});

test('an event can be made, repeated and given a task to prepare', async ({ page }) => {
  await add(page, 'Dentist today 9:30am 1h', 'Event');
  await page.getByRole('button', { name: /Dentist/ }).first().click();
  await page.getByLabel('Repeat').selectOption({ label: 'Every week' });
  await page.getByRole('button', { name: 'Add a task' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Prepare for Dentist');
  await expect(page.getByRole('button', { name: 'Dentist', exact: true })).toBeVisible();
});

test('a backup restores a deleted task', async ({ page }) => {
  await add(page, 'Keep me today');
  await nav(page, 'Calendars and data');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save a backup' }).click()]);
  await nav(page, 'Today');
  await row(page, 'Keep me').getByRole('button').click();
  await page.getByRole('button', { name: 'Delete task' }).click();
  await expect(page.getByLabel('Title')).toHaveCount(0);
  await nav(page, 'Calendars and data');
  await page.getByLabel('Backup file').setInputFiles(await file.path());
  await page.getByRole('dialog').getByRole('button', { name: 'Restore' }).click();
  await nav(page, 'Today');
  await expect(row(page, 'Keep me')).toBeVisible();
});

for (const size of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'phone', width: 390, height: 844 }]) {
  test(`every screen fits and looks right on a ${size.name}`, async ({ page }) => {
    await page.getByRole('button', { name: 'Add five to start' }).click();
    for (const t of ['Pay electricity bill yesterday-ish due 2020-01-01', 'Call movers today 3pm 45m @home', 'Pick paint colours today 1h @home', 'Quarterly report today due in 3 days @work', 'Book checkup in 2 days @health', 'Plan birthday dinner in 5 days 2h @family', 'Look up piano lessons']) await add(page, t);
    await add(page, 'Team planning today 10am 1h', 'Event');
    await add(page, 'Lunch with Sam today 10:30am 1h', 'Event');
    await page.goto('/projects');
    if (size.name === 'desktop') await page.setViewportSize(size);
    await page.getByRole('button', { name: 'New project in Home' }).click();
  await page.getByRole('region', { name: 'Home' }).getByRole('textbox', { name: 'New project' }).fill('House move');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'House move' })).toBeVisible();
    const projectUrl = page.url();
    for (const t of ['Sort the garage today due in 4 days #house', 'Hire a van in 2 days due in 6 days #house', 'Pack the kitchen in 7 days due in 12 days #house']) await add(page, t);
    await row(page, 'Hire a van').getByRole('button').click();
    await page.getByLabel('Find a task that must finish first').fill('garage');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Leave them' }).click();
    await page.setViewportSize(size);
    await page.screenshot({ path: `test-results/shots/${size.name}-detail.png` });
    await page.getByRole('button', { name: 'Close details' }).click();
    for (const [name, path] of [['today', '/'], ['calendar', '/calendar'], ['week', '/calendar?show=week'], ['timeline', '/timeline'], ['inbox', '/inbox'], ['data', '/data'], ['account', '/account'], ['projects', projectUrl]]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await expect(page.getByText(/Loading/)).toHaveCount(0);
      await page.screenshot({ path: `test-results/shots/${size.name}-${name}.png` });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} scrolls sideways`).toBeLessThanOrEqual(0);
    }
    await page.goto('/');
    await page.getByRole('button', { name: 'Use dark theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(row(page, 'Call movers')).toBeVisible();
    await page.screenshot({ path: `test-results/shots/${size.name}-today-dark.png` });
  });
}
