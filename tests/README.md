# End-to-end tests

Playwright tests for the dealer system, run on a desktop and a phone screen size.

**They never touch the real database.** The app's config is replaced with a made-up
address, `support/fake-backend.js` answers in its place from memory, and a test fails
if the page tries to reach anywhere else. All people and cars are invented.

## Run

```
npm install
npm test              # all tests (uses the Chrome installed on the computer)
npm run test:headed   # watch them in the browser
npm run report        # open the last HTML report
```

Set `APP_DIR` to a folder to test another copy of the app instead of `../public`.

## What is covered

| File | Rules |
|---|---|
| `sign-in` | sign in by name, wrong password, no admin screens for valeters |
| `new-stock` | plate and service required, duplicate plates however they are typed, database refusal |
| `jobs` | start / finish, other people's jobs locked, two taps to undo, rollback when saving fails |
| `sales` | finished work kept on sale, deliveries grouped by day, Delivered + Undo, unfinished-car warning |
| `list` | search, staff text never run as HTML, two taps to delete, no sideways scroll |

## What is not covered

The database rules themselves (row-level security and triggers in `../supabase`) are
only imitated here, so these tests check the app, not the server's enforcement.
Photos, push notifications, live updates and the reports have no tests yet.
