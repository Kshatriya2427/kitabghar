# KitabGhar

KitabGhar is an online digital library built with React, Express, and MySQL. Browse eight library racks, search and filter books, save favorites, borrow eligible books for 30 days, and manage the collection from the administrator dashboard.

## Deploying on Railway

The repository includes a Railway configuration for building the React client and serving it from the Express API. The app is prepared for deployment, but it is not public until you connect your own hosting and database accounts.

1. Create a **private** GitHub repository and publish this project using GitHub Desktop. Check that `server\.env`, `node_modules`, `client\dist`, and `server\uploads` are not included; `.gitignore` excludes them.
2. In Railway, create a project from that repository and add a MySQL service. Keep the web service and MySQL service in the same Railway project.
3. In the web service's **Variables**, add references to the MySQL service (replace `MySQL` if you named it differently):
   ```text
   DB_HOST=${{MySQL.MYSQLHOST}}
   DB_PORT=${{MySQL.MYSQLPORT}}
   DB_USER=${{MySQL.MYSQLUSER}}
   DB_PASSWORD=${{MySQL.MYSQLPASSWORD}}
   DB_NAME=${{MySQL.MYSQLDATABASE}}
   ```
   Also set `JWT_SECRET` to a newly generated, long random value. Never put real credentials in this repository or in `VITE_API_URL`.
4. Connect to the Railway MySQL database with MySQL Workbench or another trusted MySQL client and apply `server\schema.sql`, `server\library-migration.sql`, `server\platform-migration.sql`, and `server\community-migration.sql`, in that order.
5. Add a Railway volume to the web service mounted at `/app/server/uploads`. This preserves uploaded PDFs, covers, and writing images across deployments.
6. Deploy the web service and generate a Railway public domain. Railway uses `railway.json` to build and start the app; the React site and `/api` are served from the same domain.

Razorpay checkout remains disabled until you explicitly configure its server-side keys and subscription plan prices. Database migrations and service variables must be completed before account, upload, and other database-backed features will work.

## Setup on Windows

1. Start the MySQL Server service.
2. From **Command Prompt** at the project folder, create the database and its original tables:
   ```cmd
   "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p < "server\schema.sql"
   ```
3. Apply the digital-library upgrade after the schema:
   ```cmd
   "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p < "server\library-migration.sql"
   ```
   The migration creates racks, shelves, library features, and moves the existing sample catalog into the ebook collection. It is safe to run again.
4. Apply the writing, reading-progress, and Premium upgrade:
   ```cmd
   "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p < "server\platform-migration.sql"
   ```
5. Apply the community, author profile, recommendation, and reading-challenge upgrade:
   ```cmd
   "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p < "server\community-migration.sql"
   ```
   Apply migrations in this order: `schema.sql`, `library-migration.sql`, `platform-migration.sql`, then `community-migration.sql`.
6. Copy `server\.env.example` to `server\.env`. Set the MySQL username, password, database name, and a long random `JWT_SECRET`. Keep this file private. Use Node.js 22.13+ or 24+ for PDF cover rendering.
7. Install dependencies:
   ```cmd
   npm run install:all
   npm install
   ```
8. Start the app from the project folder:
   ```cmd
   npm run dev
   ```

The React app runs at http://localhost:5173 and the API at http://localhost:5000. The catalog can display its sample books without a database connection, but accounts, uploads, favorites, borrowing, writing, reading progress, recommendations, reader discussions, challenges, author profiles, and administration require MySQL and all migrations.

If the API reports `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` during MySQL login, configure TLS with `DB_SSL_CA_PATH` or provide a trusted copy of the MySQL server RSA public key with `DB_SERVER_PUBLIC_KEY_PATH`. Do not enable unverified public-key retrieval on a network connection.

## Administration and book files

Public registration creates reader or author accounts; it does not create administrators. To promote an account, update its role directly in MySQL:

```sql
USE kitabghar;
UPDATE users SET role = 'admin' WHERE email = 'admin@example.com';
```

Sign out and back in after changing the role. The administrator dashboard lets administrators manage books, racks, shelves, categories, accounts, and borrowings.

Book covers and PDFs uploaded by an administrator are stored locally under `server\uploads\covers` and `server\uploads\books`. PDFs are served through the authenticated API; paid books require an active borrowing to open the uploaded PDF. External read, borrow, preview, and purchase links open their provider's site. KitabGhar does not process purchases.

## Writing and Premium

Signed-in readers and authors can open **Write** to create private drafts, manage chapters, upload a cover, and submit public books for administrator review. Chapter text and book details autosave. Public submissions stay out of the catalog until approved. Saved books and PDF or chapter reading positions are stored per account.

Signed-in readers can set daily, weekly, and monthly reading goals in the dashboard. Completing a book records challenge progress and unlocks milestones. Personalized recommendations use saved books, favorites, reading progress, book popularity, and optional genre interests. Readers can review books, discuss them, comment, like posts, and report inappropriate content; administrators handle those reports in **Admin → Community moderation**. Authors can edit their public profile from the dashboard, showcase published books, and be followed by readers.

The Premium Monthly and Annual prices are intentionally unset; an administrator configures them under **Admin → Premium & trials**. To enable checkout, configure the Razorpay test or live keys and webhook secret in `server\.env`, then configure the plan prices in INR. Payments are one-time and do not renew automatically. A trial does not ask for payment details and expires to the Free Plan. Trial duration, eligibility window, and free writing limits are configurable by an administrator.
