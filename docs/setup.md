# Setup and operation

## Docker Compose

Create `.env` before starting Compose. If Node.js is unavailable on the host, initialize a new installation with Docker from the project directory.

```sh
docker run --rm --user "$(id -u):$(id -g)" -v "${PWD}:/app" -w /app node:24-bookworm-slim node scripts/init.mjs
```

In PowerShell, leave out `--user "$(id -u):$(id -g)"`. On Linux it makes sure that `.env` belongs to you and not to root.

Stop any local server using port 5173. Start Piepen and check its status.

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

The first start prints a setup link, valid for one hour. Show it with `docker compose logs piepen`. If it expired, restart the container or run `docker compose exec piepen node scripts/reset-access.mjs`. The link leads through the setup in the browser: the language and the password, the authenticator app and the access to [Enable Banking](#enable-banking). The last step can wait.

Compose binds port 5173 to the host's loopback interface and mounts the named volume `finanzdaten` at `/data`. Native Node.js uses `./data`. Moving to Docker requires a backup and the original `FM_KEY`. A new container does not import an existing native database. Run only one server per dataset and keep private files out of the image.

To update an existing checkout, keep your configuration and volume, then rebuild.

```sh
git pull --ff-only
docker compose up -d --build
```

The version at the end of **Settings** tells whether the update has arrived. It is the day of the last change to the program, for example `2026.12.25`. Devices fetch a new version the next time Piepen is opened. A page that stays open loads itself again once nobody has used it for a minute.

When the server stops, it first finishes running requests and bank fetches, for at most eight seconds. Banks that are still due follow after the next start.

Installations from before the setup link no longer use `FM_TOKEN`; remove it from `.env`. Without a password, the server prints a setup link at startup. With a password but no authenticator app, Piepen asks for the app after the next sign-in. Passkeys are no longer supported.

### HTTPS and iPhone installation

Use an HTTPS origin reachable from your phone. On an iPhone, `localhost` points to the phone itself. You can use a private HTTPS endpoint or publish a domain deliberately.

1. In `.env`, set `FM_ORIGIN` to an origin such as `https://finance.example.org` without a trailing slash. Set `FM_CONTACT` to your own contact address, for example `mailto:admin@example.org`.
2. With an external reverse proxy, use the base Compose file and preserve the original Host header. The proxy must also pass on the client address as the last entry of `X-Forwarded-For`, as Caddy does by default. Without it, fetches you ask for [count as background access](#fetches-on-your-behalf). A proxy on a different host or container needs access to a reachable backend address. The default loopback binding only works from the Docker host. Restrict any private network binding to the proxy. Never serve the project directory or log callback parameters.
3. Alternatively, point DNS at your server, make ports 80 and 443 reachable and run the bundled Caddy service with `docker compose -f compose.yaml -f compose.https.yaml up -d --build`. Use both files for subsequent updates too.
4. In Safari, use **Share → Add to Home Screen**. Launch the installed app and sign in with your password and two-factor code. Leave "Stay signed in on this device for 30 days" ticked so the phone stays signed in.
5. In settings, open notifications, turn them on and send a test notification. See [WebKit's guide to Web Push for Home Screen apps on iOS 16.4 and later](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

The app stays on the device and opens from there. That copy holds no financial data, so signing in and seeing your data require a connection.

## Sign-in and lost access

Every new sign-in needs your password (at least 16 characters with letters, digits and special characters) and a six-digit code from your authenticator app (TOTP). The password is stored as a salted scrypt hash, and each code works once. Own devices stay signed in for 30 days; untick the box on a shared computer and the sign-in ends after 12 hours. Sign-ins survive server restarts. After five wrong attempts, each further attempt waits twice as long, up to 15 minutes.

- **Lost device.** Sign it out in the device list under **Settings → Sign-in & devices**. A new phone gets the app there too, after confirming the password.
- **Forgotten password or lost authenticator app.** Run the reset on the server. It removes the password, the app and every sign-in, and prints a new setup link. With Docker: `docker compose exec piepen node scripts/reset-access.mjs`. Natively: `node scripts/reset-access.mjs` in the Piepen folder. The server can keep running.

## Enable Banking

Piepen uses the [Account Information API](https://enablebanking.com/docs/api/reference/) for read-only access. Enter banking credentials and authorization codes only in the bank's own consent flow.

Your installation needs an application of its own at Enable Banking. The last step of the setup leads you there. If you skipped it, open **Settings → Bank sync → Access**.

1. **Decide on the address.** The application contains the address of your installation, so set up [HTTPS](#https-and-iphone-installation) first if you want it. If the address changes later, add the new `FM_ORIGIN` plus `/callback` to the redirect URLs of the application.
2. **Register the application.** Piepen opens the [control panel](https://enablebanking.com/cp/applications) and shows what to enter. Choose "Production", because the sandbox has no real banks. After **Register** your browser downloads the private key as a `.pem` file. Leave applications of other programs unchanged. Each additional user needs a separate installation, application and key.
3. **Choose the key file in Piepen.** Its name contains the application ID. If you renamed it, Piepen asks for the ID. Then it checks the application and tells you what is still missing.
4. **Link your accounts.** Choose **Activate by linking accounts** in the control panel and link every account that Piepen is supposed to fetch, in accordance with the [provider's terms](https://enablebanking.com/terms/). Check the access in Piepen again afterwards.
5. **Connect your banks.** Choose **Connect bank**, a country and a bank, and authorize access.

Piepen stores the key encrypted. You can delete the downloaded file or keep it in a safe place. To use another application later, choose **Change** in the same window and connect your banks again afterwards.

### Access in `.env`

The key can stay in a file on the server instead. Set `EB_APP_ID` in `.env` to the application ID and `EB_KEY_FILE` to the path of the private RSA PEM file **as seen by the server**. For Docker, a protected file at `./secrets/bank.pem` is mounted read-only at `/run/secrets/bank.pem`. For native Node.js, use a private location outside the project. Then restart the server or recreate the Compose container. Keep the key and configuration out of Git, chats and issues.

This access takes precedence over one that was set up in the app, and the app does not offer to change it. It also accepts a sandbox application for testing. To move it into the app, empty both lines in `.env`, restart the server and choose the same key file under **Bank sync**. Your banks stay connected.

For a fresh native installation without an existing `.env`, you can use `node scripts/setup.mjs` instead of `node scripts/init.mjs`. It prompts for the application ID, PEM path and optional HTTPS origin, then creates the configuration with a new encryption key.

### What a bank delivers

The bank controls which accounts and cards are accessible, how much history it returns, request limits and consent expiration. Regular sync requests all transaction statuses without an upper date limit. It imports booked EUR transactions and keeps a separate snapshot of pending entries (PDNG) and holds (HOLD). Card debits use the purchase date for available income and monthly statistics, while the bank ledger retains the posting date. Piepen prefers the transaction date, then a recognizable card purchase date in the payment description. A pending card debit with neither uses its first observation as a budget fallback. History backfills still request BOOK only. The line **Pending** in the window of an account says how many reservations the bank last reported. None there does not prove that the bank never reports any, so compare with a known outstanding authorization in the banking app. Piepen prefers a booked balance. A fallback balance may include pending transactions or a credit line. Check it against your bank.

### Synchronization and history

The server checks each connection at startup and once a minute. Regular sync runs every eight hours. Under **Settings → Bank sync** choose 6, 12 or 24 hours instead. The choice applies to all banks at once and counts from their last fetch. There is no shorter interval because many banks allow only four fetches a day in the background. Different banks are fetched at the same time, so a slow one does not hold up the others, and new transactions appear as soon as their bank has answered. **Accounts → Bank connections** shows the progress of a running sync, otherwise the last and the next fetch in device time. A manual sync and the refresh on opening end with a message that says how many accounts are current and how many transactions are new. If a bank is missing, the line below the title of the overview names it with the time of the next attempt. Select the line to get to the connections. Banks that need something stand at the top there with the reason. Manual sync can run earlier, but respects bank pauses. **Retry failed syncs** retries only failed or deferred accounts on eligible connections. It skips healthy accounts, excluded accounts and expired consents. After upgrading, old failures without account-level details are retried at connection level.

Expand a connection under **Accounts → Bank connections** to see failures per account and open **Diagnostic log**. The encrypted bank record retains up to 12 individual requests per account, including one-time history requests. Entries contain a timestamp, request mode, stage, elapsed time, transaction page number where applicable and recognized error codes. Each Enable Banking request has a 60-second timeout. Older entries have no duration. Raw responses, provider messages, account identifiers, amounts and credentials are omitted from the event. Older failures cannot be reconstructed. If an account has never been imported, select **Exclude from sync** to skip it without disconnecting the other accounts. To restore it, select it under **Excluded accounts**.

For network failures, timeouts, ASPSP_ERROR and temporary gateway errors, Piepen schedules one additional attempt after 15 minutes, at most once per account in 24 hours. Each affected account shows its own retry time. The automatic retry only requests the parts with transient failures and preserves the timestamps of successful parts. A partial retry leaves the regular schedule intact. No automatic history backfill is scheduled.

HTTP 429 stops further account requests to that bank. The server honors Retry-After (seconds or HTTP date, with a one-minute minimum). Without a usable value, consecutive limits pause requests for 8, 16 and then 24 hours. Pauses survive restarts and also apply to history downloads. After a pause Piepen resumes normal transaction sync automatically. Restart a failed history download separately.

A consent has to be renewed when it ends, usually after 180 days. From two weeks before that, the overview and the connection show **Renew**, and a push notification reminds you once before and once after the end. Renewing leads to the bank's consent page for the same bank. Choose the same accounts there. Transactions, categories and contracts stay.

### Fetches on your behalf

Banks limit how often data may be fetched in the background, usually to four times a day. Fetches you ask for do not count if the bank learns about it. When you sync by hand, import history, connect a bank or open the app, Piepen therefore sends your IP address and what your browser says about itself (user agent, languages, accepted formats and compression) to Enable Banking and the bank. These details are not stored. The scheduled sync sends none.

Opening the app refreshes banks whose last fetch is more than two hours old, and right away those that refused a fetch in the background. Turn this off under **Settings → Bank sync**.

All of this needs a public address. With a private one, for example inside your home network, your fetches count as background access and opening the app fetches nothing. **Bank sync** tells you when that is the case. If a bank rejects these details or reports its limit despite them, opening the app leaves it out for a week. A limit reached that way also pauses manual sync.

Live sync saves balances and complete transaction pages independently. A partial account stays eligible for retries. A failed transaction fetch keeps the previous bookings, holds and transaction cursor. If no balance has ever arrived, the account shows a dash and contributes nothing to the total until a balance arrives. Check the separate timestamps in the account details before relying on projections.

On the first transaction page of an initial live import, an HTTP 422 without a recognized provider code allows one shorter request per connected account (90 days, or 30 when 90 was requested). This does not change your default. Use manual history backfill for earlier records. This fallback never applies to subsequent pages, incremental updates or manual backfills.

The initial request defaults to one year. Subsequent requests overlap by 14 days. Under **Settings → Bank sync** choose 90 days, 180 days or 1, 2, 3 or 5 calendar years for new accounts. The choice is saved at once and affects future connections across the installation, even before you connect the first bank. SQLite stores this setting encrypted.

To fetch earlier transactions for an existing account, select the account and a range and request a historical import. This one-time request leaves the default unchanged. **As far as possible** lets Enable Banking find the longest period the bank offers; this can take several requests to the bank. Piepen merges pages by the bank's entry reference, or by date, amount, counterparty and reference text if the bank supplies none. It reports the number of additions and remembers per account how far back the bank delivered, so the dialog shows whether the bank stopped before the requested date. Enable Banking does not publish this limit in advance. The earliest delivered date can also be the account's opening. Some banks only release transactions older than 90 days right after a new authorization; renew the consent and import straight away if the history stops at 90 days. Shorter ranges retain older data. What a bank no longer delivers can come from an [export of Finanzguru](usage.md#older-transactions-from-finanzguru).

### Manage accounts

Open account management from the overview or settings. Savings accounts form a separate group. Other accounts, including credit cards, appear with checking accounts. Changing the group preserves names and balances.

- **Reorder accounts.** Choose the sort action. Drag the handle on the right or select a position on the left. Each group has its own order. Save to apply it across devices or close the dialog to discard the changes.
- **Mark a closed account.** Turn on **Mark account as closed** in the window of the account. Piepen no longer fetches it and leaves its balance out of all sums, but keeps its transactions. The bank consent stays active for the other accounts.
- **Remove an account.** This removes its transactions from the financial overview and excludes the account from future imports. Bank consent stays active. The account then stands below the bank connections under **Excluded accounts**.
- **Look at an excluded account.** Select it there to see what the bank says about it: the type, the product, the holder and the account number, along with the consent and the last fetch. Of a card you only see the last four digits. If Piepen does not know these details yet, it asks the bank for them once when you open the account. This fetches neither balance nor transactions. Tap the name to change it. The name stays when the account comes back. **Activate account again** fetches the available history on the next sync.
- **Disconnect a bank.** This ends the selected session and removes its cached bank data. Previously imported transactions remain in the shared financial records.

## Encrypted backups and recovery

Piepen encrypts payloads using AES-256-GCM and derives separate record and backup keys from `FM_KEY`. **Recovery requires the original `FM_KEY`.** Store it separately from your backups. Protect `.env` and private PEM files.

- At startup and hourly, the server checks for a backup for the current UTC day. After the first personal dataset exists, it keeps 30 automatic daily backups in the data directory's `backups` folder. **Settings → Data & backup** shows when the last one was made.
- **Download backup** there downloads a manual `.fmb` backup. Manual backups also remain on the server until removed separately. Keep an off-server copy.
- Backups include bank connections, an access to Enable Banking that was set up in the app, the password hash, the authenticator secret and push subscriptions. They exclude `.env`, a key file on the server, active browser sessions and open setup links. After a restore, sign in with the password and authenticator app from the time of the backup, or run `scripts/reset-access.mjs`. Renew expired bank consent after recovery.

### Native restore

Use the original key in `.env` and an empty destination directory.

```sh
node scripts/restore.mjs backup.fmb restored
```

Verify the restored data, stop the server, set `FM_DATA` to the new directory in `.env` and restart the server.

### Docker restore

Use a **new Compose project with an empty volume** and the original key. Put the backup in `secrets/backup.fmb`. Keep the old volume until recovery is verified.

```sh
docker compose build
docker compose run --rm piepen node scripts/restore.mjs /run/secrets/backup.fmb /data
docker compose up -d
```
