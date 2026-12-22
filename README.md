# Piepen

Piepen is a self-hosted personal finance app for one person using multiple devices. It tracks euro accounts, categorizes transactions, detects recurring payments and forecasts how much income remains. The interface is in German.

- **Bank sync** with read-only access through Enable Banking
- **Contracts and forecasts** for the next 30 to 90 days
- **Local category learning** without external AI services
- **Password and two-factor sign-in**, device sync and push notifications
- **Encrypted storage and backups** using AES-256-GCM

Open `Piepen.html` for a demo with fictional data. It stores its own data unencrypted in the browser and has no bank access or sync.

## Quick start

You need Node.js 24.

```sh
npm ci
node scripts/init.mjs
node server.mjs
```

1. Open the setup link the server prints at startup. It is valid for one hour and works once.
2. Choose a password and add Piepen to an authenticator app such as Aegis, 2FAS or Google Authenticator.
3. [Set up Enable Banking](docs/setup.md#enable-banking) and connect your bank.

Keep `FM_KEY` in a safe place. **Backups cannot be restored without it.** Never commit or share `.env` or your bank key.

To use Docker instead, run `docker compose up -d --build` after creating `.env`. See [setup and operation](docs/setup.md) for HTTPS, iPhone installation, updates and recovery.

**Sign-in:** Every new sign-in needs your password (at least 16 characters with letters, digits and special characters) and a six-digit code from your authenticator app (TOTP). The password is stored as a salted scrypt hash, and each code works once. Own devices stay signed in for 30 days; untick the box on a shared computer and the sign-in ends after 12 hours. Sign-ins survive server restarts. After five wrong attempts, each further attempt waits twice as long, up to 15 minutes.

**Lost device:** Sign it out in the device list under **Einstellungen → Anmeldung & Geräte**. A new phone gets the app there too, after confirming the password.

**Forgot the password or lost the authenticator app:** Run the reset on the server. It removes password, app and every sign-in, and prints a new setup link. With Docker: `docker compose exec piepen node scripts/reset-access.mjs`. Natively: `node scripts/reset-access.mjs` in the Piepen folder. The server can keep running.

## Documentation

- [Setup and operation](docs/setup.md) covers Docker, HTTPS, bank access and backups.
- [Using Piepen](docs/usage.md) explains categories, contracts, forecasts, sync and notifications.

## Development

```sh
npm test
npm run format
npm run build
```

`npm run build` regenerates `Piepen.html`. Run it after frontend changes. `test/ui.test.mjs` clicks through the app in headless Firefox and is skipped when Firefox is not installed. Set `FIREFOX` to its path if it is not found. GitHub Actions checks formatting, tests, the build and the Docker container.

| Path                    | Contents                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `server.mjs`, `server/` | HTTP server, sign-in, bank access, storage and training                                            |
| `shared/`               | Calculations and categorization for browser and server. `engine.mjs` re-exports the topic modules. |
| `web/`                  | Frontend, with views and dialogs in `web/ui/` and stylesheets in `web/styles/`                     |
| `scripts/`              | Setup, restore and build commands                                                                  |
| `test/`                 | Automated tests                                                                                    |

All files in `web/` and `shared/` are publicly served. The server fills in the service worker's file list and cache name itself, so a changed file reaches installed apps without a manual version bump. Stylesheets load in the order `web/index.html` links them, so a later file overrides an earlier one. Write code comments, commit messages and documentation in English. Keep the interface in German.

## License

No open-source license has been selected yet.
