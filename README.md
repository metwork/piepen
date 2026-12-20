# Piepen

Piepen is a self-hosted personal finance app for one person using multiple devices. It tracks euro accounts and credit cards, categorizes transactions, identifies recurring payments and estimates how much income will remain at the end of the current period. The interface is in German.

The demo uses fictional transactions, including a price increase and a credit card settlement. Demo data stays separate from your synced accounts.

## Quick start

Use Node.js 24 and npm. From the project directory, run the following commands for a new installation.

```sh
npm ci
node init.mjs
node server.mjs
```

Open [Piepen](http://localhost:5173/). The initializer creates `.env` and a `secrets` directory. It will not overwrite an existing configuration. Skip initialization on an existing installation.

1. Sign in with the value of `FM_TOKEN` from `.env`. Treat it as a password. Keep the separate encryption key `FM_KEY` for recovery.
2. Open settings using the profile icon. Under devices and security, add a passkey and confirm on your device. If you change domains, use the access token to sign in on the new domain and register a new passkey.
3. [Configure Enable Banking](#enable-banking), then open account management and connect your bank.
4. Sign out from settings. Sessions use HTTP-only cookies and expire after at most 12 hours or when the server restarts. **Überall abmelden** ends all sessions at once.

**Lost device:** Open **Passkeys verwalten** under devices and security and remove its passkey. This also signs out all other devices. If the access token was stored on the device, replace `FM_TOKEN` in `.env` and restart the server.

**Local demo mode:** The standalone `Piepen.html` file and an unconfigured server use unencrypted browser storage. They provide no authentication, device sync, bank access or push notifications.

## Docker Compose

Create `.env` before starting Compose. If Node.js is unavailable on the host, initialize a new installation with Docker from the project directory.

```sh
docker run --rm -v "${PWD}:/app" -w /app node:24-bookworm-slim node init.mjs
```

Stop any local server using port 5173. Start Piepen and check its status.

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

Compose binds port 5173 to the host's loopback interface and mounts the named volume `finanzdaten` at `/data`. Native Node.js uses `./data`. Moving to Docker requires a backup and the original `FM_KEY`. A new container does not import an existing native database. Run only one server per dataset and keep private files out of the image.

To update an existing checkout, keep your configuration and volume, then rebuild.

```sh
git pull --ff-only
docker compose up -d --build
```

### HTTPS and iPhone installation

Use an HTTPS origin reachable from your phone. On an iPhone, `localhost` points to the phone itself. You can use a private HTTPS endpoint or publish a domain deliberately.

1. In `.env`, set `FM_ORIGIN` to an origin such as `https://finance.example.org` without a trailing slash. Set `FM_CONTACT` to your own contact address, for example `mailto:admin@example.org`.
2. With an external reverse proxy, use the base Compose file and preserve the original Host header. A proxy on a different host or container needs access to a reachable backend address. The default loopback binding only works from the Docker host. Restrict any private network binding to the proxy. Never serve the project directory or log callback parameters.
3. Alternatively, point DNS at your server, make ports 80 and 443 reachable and run the bundled Caddy service with `docker compose -f compose.yaml -f compose.https.yaml up -d --build`. Use both files for subsequent updates too.
4. In Safari, use **Share → Add to Home Screen**. Launch the installed app, sign in and add a passkey. iOS handles device verification with Face ID, Touch ID or the device passcode. Piepen receives no biometric data.
5. Under devices and security, enable push and send a test notification. See [WebKit's guide to Web Push for Home Screen apps on iOS 16.4 and later](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

The service worker caches static assets only. Sign-in and access to server data require a connection.

## Enable Banking

Piepen uses the [Account Information API](https://enablebanking.com/docs/api/reference/) for read-only access. Enter banking credentials and authorization codes only in the bank's own consent flow.

1. Register a separate application in the [Enable Banking control panel](https://enablebanking.com/cp/). Leave any existing Actual Budget application unchanged. Use the sandbox for testing. For personal production access, link your own accounts in accordance with the [provider's terms](https://enablebanking.com/terms/). Each additional user needs a separate installation, application and keys.
2. Register the exact redirect URL `FM_ORIGIN` plus `/callback`. For example, use `https://finance.example.org/callback` or, if accepted, `http://localhost:5173/callback`.
3. Set `EB_APP_ID` in `.env` to the application ID. Set `EB_KEY_FILE` to the path of the private RSA PEM file **as seen by the server**. For Docker, a protected file at `./secrets/bank.pem` is mounted read-only at `/run/secrets/bank.pem`. For native Node.js, use a private location outside the project. Keep the key, token and configuration out of Git, chats and issues.
4. For a fresh native installation without an existing `.env`, you can use `node setup.mjs` instead of `node init.mjs`. It prompts for the application ID, PEM path and optional HTTPS origin, then creates the configuration with a new access token and encryption key.
5. Restart the server or recreate the Compose container. Sign in, open account management, choose a country and bank, then authorize access.

The bank controls which accounts and cards are accessible, how much history it returns, request limits and consent expiration. Piepen imports booked EUR transactions only. It prefers a booked balance. A fallback balance may include pending transactions or a credit line. Check it against your bank.

### Synchronization and history

The server checks every 15 minutes whether eight hours have elapsed since the last attempt. It also checks at startup. Manual sync runs an additional request and reports successful accounts out of all active accounts. Expired consent counts as a failure. Excluded accounts do not count. Check account management for errors and reconnect after consent expires.

The initial request defaults to one year. Subsequent requests overlap by 14 days. In bank settings, choose 90 days, 180 days or 1, 2, 3 or 5 calendar years. Saving the default affects future connections across the installation, even before you connect the first bank. SQLite stores this setting encrypted.

To fetch earlier transactions for an existing account, select the range and account and request a historical import. This one-time request leaves the default unchanged. Piepen merges pages by the bank's entry reference, or by date, amount, counterparty and reference text if the bank supplies none. It reports the number of additions and the earliest stored date. Shorter ranges retain older data. A successful response does not guarantee complete history.

### Manage accounts

Open account management from the overview or settings. Savings accounts form a separate group. Other accounts, including credit cards, appear with checking accounts. Changing the group preserves names and balances.

- **Reorder accounts.** Choose the sort action. Drag the handle on the right or select a position on the left. Each group has its own order. Save to apply it across devices or close the dialog to discard the changes.
- **Remove an account.** This removes its transactions from the financial overview and excludes the account from future imports. Bank consent stays active. Reactivate it in the excluded accounts section to fetch available history on the next sync.
- **Disconnect a bank.** This ends the selected session and removes its cached bank data. Previously imported transactions remain in the shared financial records.

## Using Piepen

| Tab | What you can do |
| --- | --- |
| Overview | Check available income, open statistics and view transactions for a single account or an entire group. |
| Transactions | Search and filter transactions, correct categories and review possible transfers. |
| Contracts | Review recurring income and expenses by frequency or check the next 90 days in the calendar. |
| Analysis | Explore balances, spending categories and forecasts. Select a chart segment or category to view matching transactions for the selected period. Reset filters to return to the full list. |

The profile icon opens settings. Choose the income period and search categories under analysis settings. Manage accounts and history under banking. Open devices and security for passkeys, notifications and backups. You can also export existing transactions to CSV with an account column.

### Categories and internal transfers

Piepen checks the counterparty and payment reference locally. Open a transaction to see the matching text or the source of the assignment. For example, “Imbiss” maps to dining, “Baeckerei” to groceries and “Friseure” to personal care. Create categories and subcategories with colors and symbols. Filtering a parent includes its children.

For otherwise unclassified debits, Piepen compares business types across German spelling variants, split words and common compounds. Longer terms allow one missing, extra, replaced or transposed letter. For example, “Getraenkemark” matches “Getränkemarkt” and “Backerei” matches “Bäckerei”. Ambiguous typo matches within a field are discarded. The fallback runs on existing transactions without another bank sync.

When correcting a category, Piepen learns the normalized counterparty name across accounts by default. Clear the learning checkbox for a one-off correction. Learned rules also apply to older automatically classified transactions. An explicit transaction category takes priority.

An internal transfer requires different accounts, equal and opposite amounts, dates at most four days apart and supporting evidence such as a matching IBAN, reference or same-day name. Ambiguous pairs appear for review. Each entry can belong to at most one pair. Exclude an incorrect match or set the transfer category manually.

### Merchant directory

Open **Einstellungen → Auswertung → Händler verwalten** to search the local directory, show merchants from your own transactions, edit display names and categories, or enter additional statement aliases separated by commas. Reset an edited built-in to its default or remove a custom entry. Changes are stored with your financial data. They apply to earlier debits as well. Transaction details retain the original bank name and reference. Contract identifiers and transaction IDs stay unchanged.

The directory matches whole words and phrases in the payee and then the reference. This can identify a merchant behind PayPal, Klarna, Stripe or SumUp when the statement contains a recognizable name. A processor name alone cannot identify the merchant. Manual assignments take priority. For unknown merchants Piepen also accepts optional four-digit merchant category codes from bank data where supplied. It never interprets a bank transaction code as an MCC. See the [Visa merchant category reference](https://www.visa.com/vcom-assets/content/dam/VCOM/download/merchants/visa-merchant-data-standards-manual.pdf).

Groceries and bakeries use **Lebensmittel**. Cafés, restaurants and food delivery use **Restaurants**. Music and video services share **Streaming**. AI services use **KI-Abos**. Existing assignments to the former combined AI and software category migrate to **KI-Abos** for recognized AI merchants and **Software** otherwise.

The local SVG paths and brand colors in logos.mjs come from [Simple Icons v13.21.0](https://github.com/simple-icons/simple-icons/tree/13.21.0) ([CC0](https://github.com/simple-icons/simple-icons/blob/13.21.0/LICENSE.md)). Brand marks belong to their respective owners. See the [Simple Icons disclaimer](https://github.com/simple-icons/simple-icons/blob/13.21.0/DISCLAIMER.md). Other entries use initials. Displaying logos makes no third-party requests.

### Local category learning

Open **Einstellungen → Intelligente Kategorisierung** to enable or disable the model, check training status, start a run or review unresolved transactions. Learning is enabled by default. It requires examples from at least six distinct normalized merchants and two categories. Confirm a suggested category or choose one with learning enabled. Transfers, generic income, salary, refunds, miscellaneous entries, one-off corrections and unconfirmed predictions are excluded. Existing merchant rules also supply labels.

The server trains in a Node.js worker after bank imports (including historical data), after five new corrections and when the previous run is at least 24 hours old (checked on startup and hourly). Removing examples can trigger an earlier refresh. The standalone version trains locally while open. No external ML service, GPU or separate container is required. Each run rebuilds the model from up to 4,000 recent examples, capped at eight per merchant. Scores and statistics are saved alongside the transactions. Model weights are discarded after scoring.

Multinomial logistic regression uses binary TF-IDF features from merchant names and payment notes (words and character sequences), amount ranges, direction and recurrence. Explicit assignments, learned merchant rules and exact text matches take precedence. With sufficient text overlap and matching direction, a score of at least 85% applies the prediction ahead of approximate spelling matches. Scores from 50% up to that threshold can be reviewed as suggestions.

The displayed accuracy measures a separate test fit that excludes every fifth merchant in sorted order. It counts correct top predictions across held-out transactions, including abstentions as misses, before fitting on all selected examples. Small test sets can fluctuate substantially. A prediction score is not a measured success rate.

### Available income

Choose the period in settings.

- **Calendar month** starts on the first day of the current month and ends on the last.
- **Pay cycle** starts on the last booked payday and ends the day before the next expected salary. Without an established series, Piepen estimates the next payday one month after the deposit. If the salary is late, the period only resets when it arrives.

Statistics adds booked and expected income, then subtracts booked expenses, expected debits and estimated everyday spending. Expand expected payments to see the individual amounts and dates. Outstanding payments due today count. Everyday estimates start tomorrow. The next salary belongs to the next pay cycle. Earlier balances and internal transfers are excluded.

The estimate covers all accounts and can be negative. An individual checking account may have less money available. The separate monthly result includes only booked transactions for that calendar month and shows transfers separately.

### Recurring payments

Piepen groups transactions by normalized counterparty, account and direction. It looks for intervals of 1, 2, 3, 6 or 12 months with four days of tolerance. Amount changes over 15% require three regular dates or manual confirmation. Two similar purchases in everyday spending categories generally need a subscription indicator. Review, confirm, edit or reject detected series. Irregular suggestions enter the forecast only after confirmation.

You can also add a contract before the first payment. Choose the account, counterparty, direction, amount, first date and interval. For a salary, choose income and the salary category. Use the bank's counterparty name for matching and a separate display name if needed. Each combination supports one series. A booking up to four days early can satisfy a scheduled manual payment. Planning creates no transactions and leaves the current balance unchanged.

For detected series, the matching account, direction and counterparty come from the original transactions. You can change the display name, category, interval, due day and planned amount. Forecasts use the latest amount unless overridden. Price increases of at least one cent reflect actual debits and may include variable charges. You can delete manually created contracts.

The optional end date is the **last day a payment may be due**. Set a past or future date to stop forecasting later payments. The cancellation filter lists dated contracts. Contracts without future payments remain editable. Clear the cancellation and save to resume planning. This only changes Piepen's projections and preserves transaction history.

### Daily forecast

Forecast all accounts or one account for 30, 60 or 90 days. Piepen identifies the lowest balance and the first day below zero. Future internal transfers are excluded. Explore the chart by touch, mouse, arrow keys, Home or End. Open a day in the weekly calendar for itemized payments. Red and green mark recurring debits and credits. A purple ring marks the lowest daily balance. The chart nets payments on the same day.

- **Fixed** uses recurring payments on their expected dates.
- **Realistic** also estimates everyday expenses by category. The overview and available income use this model.
- **Cautious** raises everyday estimates by 15–60% according to weekly variation, with a 45% fallback for limited history. The shaded range illustrates higher and lower spending scenarios. It does not represent a probability.

The model uses up to 90 days of history. After six weeks, recent spending receives greater weight with a 45-day half-life. Four similar purchase dates spaced 7 or 14 days apart can establish a pattern. Otherwise, at least four spending days and four weeks of history allow weekday weighting. Three salary deposits and eight weeks of history allow adjustments for the week after payday.

With little history the model spreads spending evenly. After four full weeks, the model caps unusually expensive weeks at twice the median weekly amount. If the median is zero, it needs at least three weeks with spending to estimate a cap. One-off expenses and short histories can still distort results.

### Forecast accuracy

The server keeps the latest realistic total forecast for 1, 7, 30, 60 and 90 days ahead per Berlin calendar day. It checks hourly and updates today's snapshot on save. The encrypted archive includes today and up to 90 previous days and is part of backups. Changing the account set restarts comparisons. Standalone mode records snapshots only on save. The demo keeps no history.

Compare earlier projections with the current total balance in forecast analysis. Pending transactions can change the difference during the day. After 21 completed daily comparisons, Piepen can correct recurring category errors by up to 20%. At least two unambiguous date comparisons can shift a due date by up to four days. A manually chosen day takes priority.

The 30-day backtest highlights uncategorized spending and reruns the current rules using only earlier transactions. It reconstructs the starting balance from today's total and recent activity. Matches require the same counterparty, account and direction within four days. Amount differences affect the balance comparison.

## Device sync and notifications

SQLite stores financial data, bank connections, passkey registrations and push subscriptions in separate encrypted records. Server mode does not write new financial data to local storage. Previous local copies remain at their original browser origin. An empty server can import them from account management in the same browser at the same origin. Switching between `127.0.0.1` and `localhost` changes the storage origin.

Changes are saved immediately after confirmation. Active devices check for updates every 15 seconds and when returning to the app. Open forms stay intact during background refreshes. If a bank sync changes the data while a form is open, saving is rejected and you need to repeat the change. If two devices edit the same version, the first save wins. Piepen reloads the saved version and asks you to repeat the rejected change.

Push notifications cover higher contract debits and unusually large individual expenses from the past seven days. With at least three earlier payments to the same counterparty in 90 days, the threshold is three times the median with a €50 minimum. Otherwise it is €300. Transfers and recurring charges are excluded from the outlier check. The initial import sends no alerts. Messages omit merchant names and amounts. Subscriptions persist after sign-out. Disable push and sign out before handing a device to someone else.

## Encrypted backups and recovery

Piepen encrypts payloads using AES-256-GCM and derives separate record and backup keys from `FM_KEY`. **Recovery requires the original `FM_KEY`.** Store it separately from your backups. Protect `.env` and private PEM files.

- At startup and hourly, the server checks for a backup for the current UTC day. After the first personal dataset exists, it keeps 30 automatic daily backups in the data directory's `backups` folder.
- Download a manual `.fmb` backup under devices and security. Manual backups also remain on the server until removed separately. Keep an off-server copy.
- Backups include bank connections, passkey registrations and push subscriptions. They exclude `.env`, the bank PEM and active browser sessions. Renew expired bank consent after recovery.

### Native restore

Use the original key in `.env` and an empty destination directory.

```sh
node restore.mjs backup.fmb restored
```

Verify the restored data, stop the server, set `FM_DATA` to the new directory in `.env` and restart the server.

### Docker restore

Use a **new Compose project with an empty volume** and the original key. Put the backup in `secrets/backup.fmb`. Keep the old volume until recovery is verified.

```sh
docker compose build
docker compose run --rm piepen node restore.mjs /run/secrets/backup.fmb /data
docker compose up -d
```

## Development

Run `npm ci` to install the development tools. Run `npm test` for tests using temporary data and simulated services. Run `npm run format` to format the code and `npm run build` to regenerate the standalone `Piepen.html` after frontend changes. GitHub Actions checks all three on every push to `main` and on pull requests.

The frontend starts in `app.mjs`. Views and dialogs live in `ui-*.mjs`, with shared state in `ui-state.mjs` and button actions in `ui-actions.mjs`. Add new modules to the file lists in `server.mjs` and `sw.js`. `engine.mjs`, `classifier.mjs` and `merchants.mjs` run in both the browser and the server. Write code comments, commit messages and README updates in English. Keep the interface in German.

## License

No open-source license has been selected yet.
