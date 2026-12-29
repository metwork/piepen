<div align="center">

<img src="docs/images/logo.png" width="128" alt="Piepen logo: a small bird with a coin in its beak">

# Piepen

**Your accounts, contracts and forecasts in one place. On your own server.**

[Try it](#try-it) · [Quick start](#quick-start) · [Using Piepen](docs/usage.md) · [Setup and operation](docs/setup.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-dark.png">
  <img src="docs/images/overview-light.png" width="880" alt="The overview with the amount left until the next salary, the news, the balance of each account and the latest transactions">
</picture>

</div>

Piepen is a personal finance app for one person on all of their devices. It fetches the transactions of your euro accounts, sorts them into categories, finds your contracts and shows how much of your income is left. The interface comes in English and German. The name is German: _piepen_ means to chirp, and _Piepen_ is slang for money.

## What it does

- **Knows what is left.** See how much you can still spend until the end of the month or the next salary. Contracts that are still due are already taken off.
- **Fetches transactions on its own.** Piepen reads your bank accounts through [Enable Banking](https://enablebanking.com/), every eight hours or at the interval you choose, and when you open the app. Older ones can come from a Finanzguru export.
- **Finds contracts.** It recognizes recurring payments, shows when the next one is due and points out price increases.
- **Says what is new.** The overview points out what deserves a look, such as a possible double charge, a debit that did not arrive or an account that is about to run out of money.
- **Looks ahead.** The forecast shows your balance for the next 30, 60 or 90 days and its lowest point.
- **Explains your spending.** Compare categories with your usual amounts, set budgets, and check your emergency fund, savings rate, fixed costs and the year in review.
- **Sorts by itself.** A merchant directory and a model that learns from your corrections assign the categories, without any external AI service.

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/phones-dark.png">
  <img src="docs/images/phones-light.png" width="880" alt="Transactions, contracts, insights and the forecast on a phone">
</picture>

_Transactions, contracts, insights and forecast on the phone. All pictures show fictional data._

</div>

Add Piepen to the home screen of your phone and it works like any other app, with notifications about higher contract debits, unusual spending and bank consents that are about to end.

## Your data

- Everything is stored on your server and encrypted with AES-256-GCM, and so are the daily backups.
- Every new sign-in takes a password and a code from an authenticator app.
- Bank access is read-only.
- Logos and icons ship with the app, so showing them contacts nobody.

## Try it

Open [`Piepen.html`](Piepen.html), choose **Download raw file** and open the file in your browser. It shows the app with fictional data and needs no server. What you enter there stays unencrypted in that browser, and there is no bank access or sync.

## Quick start

You need Docker with Compose.

```sh
git clone https://github.com/metwork/piepen.git
cd piepen
docker run --rm --user "$(id -u):$(id -g)" -v "${PWD}:/app" -w /app node:24-bookworm-slim node scripts/init.mjs
docker compose up -d --build
docker compose logs piepen
```

In PowerShell, leave out `--user "$(id -u):$(id -g)"`.

Open the setup link from the log. It is valid for one hour and works once. The setup has three steps:

1. Choose the language and a password.
2. Add Piepen to an authenticator app such as Aegis, 2FAS or Google Authenticator.
3. [Set up Enable Banking](docs/setup.md#enable-banking), the service that fetches your accounts. This step can wait.

After that you connect your first bank.

`scripts/init.mjs` writes the configuration to `.env`. Keep `FM_KEY` from that file in a safe place. **Backups cannot be restored without it.** Never commit or share `.env` or your bank key.

To use Piepen on your phone, [put it behind HTTPS](docs/setup.md#https-and-iphone-installation). It is best to do this before you set up Enable Banking, which has to know the address of your installation.

### Without Docker

You need Node.js 24. The server prints the setup link when it starts.

```sh
npm ci
node scripts/init.mjs
node server.mjs
```

## Documentation

- [Using Piepen](docs/usage.md) explains categories, contracts, forecasts, insights and notifications.
- [Setup and operation](docs/setup.md) covers Docker, HTTPS, bank access, updates and backups.
- [Sign-in and lost access](docs/setup.md#sign-in-and-lost-access) helps with a lost device or a forgotten password.

## Development

```sh
npm test
npm run format
npm run build
```

`npm run build` regenerates `Piepen.html`. If the program has changed since the last build, it also sets a new version in `shared/version.mjs`: the current day, with a number for further builds on the same day. Run it after changes to the server or the frontend and commit both files. The tests named `test/ui-*.test.mjs` click through the app in headless Firefox, one file per topic, and are skipped when Firefox is not installed. Set `FIREFOX` to its path if it is not found. GitHub Actions checks formatting, tests, the build and the Docker container.

| Path                    | Contents                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `server.mjs`, `server/` | HTTP server, sign-in, bank access, storage and training                                            |
| `shared/`               | Calculations and categorization for browser and server. `engine.mjs` re-exports the topic modules. |
| `shared/languages/`     | Translations of the interface, one file per language                                               |
| `web/`                  | Frontend, with views and dialogs in `web/ui/` and stylesheets in `web/styles/`                     |
| `scripts/`              | Setup, restore and build commands                                                                  |
| `test/`                 | Automated tests                                                                                    |

All files in `web/` and `shared/` are publicly served. The server reads them once at startup, so restart it after a change. The app starts from its copy on the device and compares its fingerprint with that of the server's files. If they differ, it fetches the new files before it shows anything, so a changed file reaches installed apps without a manual version bump. Stylesheets load in the order `web/index.html` links them, so a later file overrides an earlier one. Write code comments, commit messages and documentation in English.

### Languages

The code holds the English text of everything the interface shows, as in `t('Overdue since {day}', { day })`. `shared/languages/de.mjs` lists the German translation of each. `npm test` names every text that is missing there, and every one that is no longer used.

To add a language, translate a copy of that file and enter its code, for example `fr`, three times at the top of `shared/language.mjs`: with its name, its file and the way it writes dates and numbers. It then appears in the setup and in the settings. The app only loads the file of the chosen language.

### Merchants

`shared/directory.mjs` lists the merchants that Piepen knows, by country and category. A name that is also a word, a person or another merchant somewhere is tied to its countries with a `?`, as the comment at the top explains. `npm test` names every spelling that belongs to two merchants of the same country. For all other merchants, `shared/shop-words.mjs` lists words such as “Bakery” by language and category. `shared/purpose-words.mjs` does the same for words that say what a payment is for, such as “Rent”. `shared/payment-words.mjs` lists how banks write that somebody paid, such as “Card payment”. With them Piepen finds the payee in the text of a transaction when the bank has no field for it.

## License

No open-source license has been selected yet. Names, logos and icons of banks and merchants are trademarks of their respective owners.
