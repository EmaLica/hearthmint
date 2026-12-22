# Hearthmint

A money manager for families that runs on a small computer in your house.

Everyone gets their own private space for expenses, income and savings, and the family gets a shared one. Nothing leaves your home network unless you decide to expose it, and your data never goes to a third party.

I built it for my own family: four people, several bank accounts, no idea where the money was going. My parents save every month but never invest. My brother and I just ask when we need something. Hearthmint is my attempt to fix that without turning anyone into an accountant.

![Dashboard](docs/screenshots/dashboard.png)

![Family space](docs/screenshots/family.png)

<p>
  <img src="docs/screenshots/mobile.png" width="260" alt="Dashboard on a phone" />
  &nbsp;
  <img src="docs/screenshots/quick-add.png" width="260" alt="Adding an expense" />
</p>

## What it does

- **Private by default.** Each member has their own accounts and transactions. Other people in the family can't see them, the admin included. Net worth can be shared if you want to: not at all, total only, or with the list of accounts.
- **Shared accounts.** An account can have more than one owner, for example a joint savings account for two parents.
- **Fast to use.** Logging an expense takes three taps: amount, category, save. Your most used categories come first.
- **Works offline.** Add an expense at the supermarket with no signal. It's saved on the phone and synced when you're back online.
- **Installable.** Add it to your home screen and it behaves like an app (PWA).
- **Clear numbers.** Net worth over time, income vs spending, where the money goes each month.
- **A shared space for the house.** House accounts everyone can see, expenses paid out of your own pocket marked "for the family" (others see the expense, never your account), and who paid what this month.
- **Due dates.** Car tax, insurance, property tax, waste tax: add them once, set how often they repeat, and everyone gets a push notification a few days before. Mark one as paid and the next one is scheduled.
- **Shared goals.** A holiday, a new sofa. Everyone puts money aside from their own account and sees who chipped in.
- **Your own payments.** Tuition, a subscription, an insurance: add the amount and the date, choose whether it counts now or when you pay, and let it repeat monthly, quarterly, every six months or yearly. Debts sit on the same page: pay one, or part of it, and it goes down together with the account.
- **Budgets.** Set a monthly cap on the categories you care about and see how much is left, with a marker for how far into the month you are.
- **Personal goals.** Put money aside for a laptop or a trip, see how much to save each month to get there in time, and take it back out if plans change.
- **Wishes.** Paste a shop link or type a name and a price, compare the alternatives side by side with shipping and duties included, and see how the price moved. Something bought in pieces, like a bike, can be split into parts. Set money aside in a goal, see if you can afford it with the whole calculation in view, plan which wish comes first, and when you buy it the money moves and the expense is recorded in one step. You can undo that too.
- **Second thoughts.** Pick an amount above which Hearthmint suggests waiting 7, 14 or 30 days, then asks if you still want it. Wishes you let go stay in the list with the total you didn't spend. Set a target price and get a notification when it drops there. On Android you can share a product page straight to the app.
- **Assets and debts.** Add what doesn't sit in an account, like a flat, an ETF or a mortgage. Update the value when it changes and the net worth chart keeps the history.
- **Gifts without spoilers.** Share a wish with the family and someone can say “I’ll get it”. The others see who, you don’t: nothing in the app or its API gives it away.
- **Money requests.** Ask a parent for money for books, they approve from their phone and both ledgers update. Only the two of you see it.
- **Any family size.** One person, two, five: the setup asks who else lives with you and gives you an invite link for each of them.
- **Italian and English.**

Coming next: a savings section that shows what idle money loses to inflation and what a simple monthly ETF plan would have done, and a market watchlist with news from free public sources.

## Running it locally

You need Node 22.13 or newer.

```sh
npm install
npm run dev
```

The API starts on `127.0.0.1:8790` and the app on `http://127.0.0.1:5173`. On the first run the server prints a setup link in the terminal: open it and create your family.

To try it with fake data instead:

```sh
npm run seed:demo
HM_DATA_DIR=./data-demo npm run dev -w server
```

Then log in as `marco`, `giulia`, `luca` or `sara` with password `demo-password`.

A proper self-hosting guide (Raspberry Pi, Orange Pi, any mini PC, Docker) is on the way.

## Privacy and security

- Your data lives in one SQLite file on your machine. Back it up with `node server/dist/backup.js`, which keeps the last 14 daily copies (see below).
- Passwords are hashed with scrypt. Sessions are server-side and revocable, with `HttpOnly` / `SameSite=Strict` cookies.
- Login and recovery attempts are rate limited.
- Two-step verification with any authenticator app is optional for each person, with backup codes for a lost phone. It covers password recovery too.
- Everyone has a Security page with their signed-in devices, which can be signed out one by one, and a log of their own sign-ins and changes. Nobody else sees it, admins included.
- An admin can create a one-day link for someone who is locked out. They choose the password themselves, and they get a notice they can use to cancel the link. The only admin locked out can run `node server/dist/reset-link.js <username>` on the server.
- Pages come with a strict content security policy: only scripts from your own server run.
- On first run, the setup can only be completed with a one-time code printed in the server logs, so nobody else can claim your instance if it's reachable from outside.
- No accounts with banks, no IBANs, no tracking, no third-party scripts.
- The link preview for wishes contacts the site in the link only when you ask for it, or once a day if you turn on the price check for that wish. The request leaves from your server, refuses addresses inside your network, and the picture is saved in your database instead of being loaded from the shop.
- Whoever has root access to the server can read the database file, two-step secrets included. That's a deliberate tradeoff for now and it's documented, not hidden.

If you find a security issue, please open a private advisory on GitHub instead of a public issue.

### Backups

After `npm run build`, run this once a day from cron or a systemd timer:

```sh
HM_DATA_DIR=./data HM_BACKUP_DIR=./backups HM_BACKUP_PASSPHRASE_FILE=./passphrase node server/dist/backup.js
```

Without a passphrase the copies are plain SQLite files. With one they are encrypted with AES-256-GCM, so you can keep them on a disk or a cloud you don't fully trust. Keep the passphrase somewhere other than the server: without it the backups can't be opened. To get one back:

```sh
HM_BACKUP_PASSPHRASE_FILE=./passphrase node server/dist/backup.js restore backups/hearthmint-2026-01-31.db.enc restored.db
```

## Stack

React + Vite on the front, Hono on Node on the back, SQLite through `node:sqlite`. No native dependencies, so it installs fine on 32-bit ARM boards with 1 GB of RAM.

## License

AGPL-3.0. Use it, change it, run it for your family. If you offer it as a service to others, share your changes.
