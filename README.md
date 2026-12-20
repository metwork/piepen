# Piepen

Piepen is a self-hosted personal finance app for one person using multiple devices. It tracks euro accounts, categorizes transactions, detects recurring payments and forecasts how much income remains. The interface is in German.

- **Bank sync** with read-only access through Enable Banking
- **Contracts and forecasts** for the next 30 to 90 days
- **Local category learning** without external AI services
- **Passkey sign-in**, device sync and push notifications
- **Encrypted storage and backups** using AES-256-GCM

Open `Piepen.html` for a demo with fictional data. It stores its own data unencrypted in the browser and has no bank access or sync.

## Quick start

You need Node.js 24.

```sh
npm ci
node scripts/init.mjs
node server.mjs
```

1. Open [localhost:5173](http://localhost:5173/) and sign in with `FM_TOKEN` from the new `.env` file.
2. Set a password under **Einstellungen → Anmeldung & Geräte**. Adding an authenticator app there is recommended when Piepen is reachable from the internet.
3. [Set up Enable Banking](docs/setup.md#enable-banking) and connect your bank.

Keep `FM_KEY` in a safe place. **Backups cannot be restored without it.** Never commit or share `.env` or your bank key.

To use Docker instead, run `docker compose up -d --build` after creating `.env`. See [setup and operation](docs/setup.md) for HTTPS, iPhone installation, updates and recovery.

**Sign-in:** You sign in with your password (at least 16 characters with letters, digits and special characters) and, if set up, a six-digit code from an authenticator app (TOTP). The password is stored as a salted scrypt hash. Own devices stay signed in for 90 days; untick the box on a shared computer and the sign-in ends after 12 hours. Sign-ins survive server restarts. After five wrong attempts with the password, two-factor code or access code, each further attempt waits twice as long, up to 15 minutes. `FM_TOKEN` bypasses the two-factor code, so switch it off under **Anmeldung & Geräte** once password sign-in works on your devices. Passkeys remain available there as an option.

**Lost device:** Sign it out in the device list under **Anmeldung & Geräte**. If you forgot the password with the access code switched off, replace `FM_TOKEN` in `.env` and restart the server; a new `FM_TOKEN` switches code sign-in back on.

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

All files in `web/` and `shared/` are publicly served. Add new frontend modules and stylesheets to the cache list in `web/sw.js`. Stylesheets load in the order `web/index.html` links them, so a later file overrides an earlier one. Write code comments, commit messages and documentation in English. Keep the interface in German.

## License

No open-source license has been selected yet.
