# Motorcycle Fleet Management System

Manages a motorcycle transport fleet: motorcycles, riders, assignments, weekly RWF payments,
mobile money recording, receipts and a weekly collection report.

**Status:** Built: sign-in, dashboard, motorcycles, riders, weekly obligations, payments and
receipts, expenses, maintenance records with due-service alerts, and a monthly report with CSV
(Excel) download. Not yet built: GPS tracking, PDF export, photo and document uploads, expense
receipt uploads, and live MTN MoMo or Airtel Money integration. The GPS table already exists, so
that module can be added without a schema change.

## Stack

- **Server:** Node.js 18.18+ with Express, MySQL 8 (mysql2), JWT sign-in, bcrypt password hashing
- **Web app:** React with Vite
- Same stack as the RUNHTec ERP, so both can use the same hosting

## Setup

1. Install Node.js 18.18 or newer and MySQL 8.
2. Create the database and a user with rights on it:
   ```sql
   CREATE DATABASE runht_fleet CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'fleet'@'localhost' IDENTIFIED BY 'choose-a-strong-password';
   GRANT ALL PRIVILEGES ON runht_fleet.* TO 'fleet'@'localhost';
   ```
3. Copy `.env.example` to `.env` in the repository root and fill in every value.
   `JWT_SECRET` must be 32 characters or more in production.
4. Install packages:
   ```bash
   cd server && npm install
   cd ../client && npm install
   ```
5. Create the tables:
   ```bash
   cd server && npm run migrate
   ```
   Migrations run once each and are recorded in `schema_migrations`.
6. Create the first administrator (uses `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`):
   ```bash
   cd server && npm run seed
   ```

## Running

Development (two terminals):
```bash
cd server && npm start           # API on port 4000
cd client && npm run dev         # web app on port 5173, proxies /api to port 4000
```

Production: build the web app and let the API server serve it.
```bash
cd client && npm run build       # creates client/dist
cd ../server && NODE_ENV=production npm start
```

## Tests

```bash
cd server && npm test
```
The tests cover the date rules (Monday-to-Sunday weeks, Rwanda time) and the payment allocation
rules (oldest week first, no over-application). The database-backed parts still need manual testing
against a real MySQL database. Work through the checklist below before using the system for real money.

### Manual checklist

- Sign in with the seeded administrator. A wrong password shows the same message as an unknown email.
- Register a motorcycle and a rider. Assign the motorcycle. Check that the rider has a charge for
  the current week and the dashboard shows it as expected.
- Try to assign the same motorcycle or the same rider again. It must be refused.
- Record a cash payment for less than a week's charge. The balance and the weekly report must show it as partial.
- Record a mobile money payment with a reference. Record it again with the same reference. The second must be refused.
- Print a receipt. Check the applied weeks and the balance.
- Unassign the motorcycle. Check that the history is kept and no charge is created after the end date.
- Suspend a rider with no motorcycle. Check that no new charges are created for them. Their old balance must still show.
- Record an expense, then correct it. Check that the audit log shows the old and new amounts.
- Record a service with a next-service date in the past. It must appear under "Due for service".
- Open the monthly report for the current month. Download the CSV and open it in Excel. Check that the totals match the screen.

## Business rules (assumptions)

These are the defaults I chose. Change them in the code if your business works differently.

- **Weekly charge:** RWF 35,000 (`WEEKLY_RATE_RWF`). The rate is copied onto each assignment, so later rate changes do not alter past charges.
- **Week:** Monday to Sunday. A rider is charged for the whole week in which their assignment starts.
- **Due date:** the Monday that starts the week. Any unpaid part of a charge after its due date counts as overdue.
- **Partial payments:** applied to the oldest unpaid week first. Money beyond what is owed stays as credit and is applied when new charges appear.
- **Duplicate prevention:** a mobile money or bank reference can only be recorded once per method. Cash has no reference, so duplicate cash entries must be checked by hand.
- **Ending an assignment:** removes any unpaid charges dated after the end date. Paid charges are kept.
- **Suspended or inactive riders:** stop accruing new charges. Existing arrears remain.
- **Dashboard "monthly revenue":** payments received this month (cash basis).
- **Monthly report:** cash received is all payments dated in the month. Costs are expenses plus maintenance
  records dated in the month. A motorcycle's "collected" counts payments applied to charges for weeks starting
  in the month, so a payment in the month for an earlier week is not counted there.
- **Corrections:** expenses and service records can be corrected, but never deleted. Each correction is logged.
- **Time zone:** Rwanda (UTC+2). Business dates are calendar dates, not server clock times.
- **Roles:** `super_admin` and `admin` can change records. `operator` can only record payments and view. Only `super_admin` is created by the seed script.
- **Sensitive data:** national IDs are masked everywhere. Revealing one is logged in the audit log.
- **Audit log:** every money change and every change to motorcycles, riders and assignments is recorded in `audit_log`, in the same transaction as the change.

## Deployment

- Run the server behind HTTPS (the hosting provider's proxy or a reverse proxy such as nginx).
  `trust proxy` is already set so rate limits see the real client address.
- Put `.env` on the server only. Never commit it. Restrict its file permissions.
- Use a strong `JWT_SECRET` and a database user that only has access to `runht_fleet`.
- Back up the MySQL database daily. Payment and assignment records must not be lost.
- Run `npm run migrate` after each update, before starting the new server version.

## Layout

```
server/
  src/
    index.js          app setup, routes, scheduler
    config.js         settings from .env
    db.js             connection pool and transaction helper
    migrate.js        applies SQL migrations
    migrations/       001_initial.sql (schema)
    seed.js           creates the first administrator
    auth.js           sign-in token check and roles
    audit.js          audit log writer
    dates.js          Rwanda-time dates, Monday-to-Sunday weeks
    ledger.js         pure rules: which weeks are charged, how payments apply
    obligations.js    creates weekly charges, applies payments, balances
    validate.js       input checks
    routes/           auth, dashboard, motorcycles, riders, payments
  test/ledger.test.js
client/
  src/
    App.jsx           layout and navigation
    api.js            API calls and formatting
    pages/            Login, Dashboard, Motorcycles, Riders, Payments
```
