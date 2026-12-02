# Telegram Bot Boilerplate

A clean starter for private-chat Telegram bots using TypeScript, grammY, and SQLite. The boilerplate includes account registration and moderation, a role-based Admin Panel, user-specific time-zone settings, process restart/shutdown controls, a colorful CLI logger, and a single initial SQL migration. It contains no product-specific integrations.

## Requirements and setup

- Node.js 22.13 or newer
- pnpm 12
- Telegram bot token from [@BotFather](https://t.me/BotFather)
- Numeric Telegram user ID for the initial super administrator

```sh
pnpm install
cp .env.example .env
```

Set `BOT_TOKEN` and `TELEGRAM_SUPERADMIN_ID` in `.env`. Optional values include `DATABASE_PATH` (default `./data/bot.sqlite`) and `LOG_LEVEL` (`trace`, `debug`, `info`, `warn`, `error`, or `fatal`). Never commit `.env` or credentials.

```sh
pnpm dev       # development with restart-on-change
pnpm start     # run once
pnpm check     # typecheck, tests, lint, formatting
```

The schema is initialized from the one SQL file in `db/migrations` at startup; `schema_migrations` records the applied version. Runtime database files are local and ignored by Git.

## Built-in account and admin flow

- `/start` registers a user with `pending` status, or refreshes the account. A rejected user who starts again creates a fresh pending verification request. A blocked user stays blocked and cannot restore access by re-registering.
- Only the exact account configured in `TELEGRAM_SUPERADMIN_ID` is bootstrapped as verified with the `super_admin` role. Other users are never implicitly admins.
- `/settings` opens **Pengaturan** with **Zona Waktu** and (for authorized admins) **Admin Panel**. Time zone is stored per account and defaults to `Asia/Jakarta`.
- The Admin Panel groups account lists under **Pengguna** (active, pending approval, rejected, and blocked), with paged lists and account details. The super administrator also gets **Role** and **Permission** menus; role details show available permissions with `✅`/`▫️` state markers, and permission entries show their assigned roles. Role permissions cannot remove Admin Panel access from a role assigned to verified accounts. Moderation actions and role changes are written to audit tables.
- `/pending`, `/verify <telegram_id>`, `/reject <telegram_id>`, `/unverify <telegram_id>`, `/block <telegram_id>`, and `/unblock <telegram_id>` are command equivalents protected by permission checks. `/unblock` returns an account to `pending`; approval is still required. The super admin can grant/revoke the moderator role with `/grantmod <verified_telegram_id>` and `/revokemod <telegram_id>`.
- **Pengaturan bot** is only visible to the configured super administrator and requires confirmation for restart/shutdown. Restart restarts long polling in the current process. Shutdown stops the bot and closes SQLite; it does not terminate a parent process manager or require a service restart.
- Menus and command descriptions are available in Indonesian and English. Each user can select a display language from Pengaturan; Telegram command menus are registered for both languages. Commands and callbacks are accepted in private chats only. Admin actions are checked on every callback; hiding a button is not considered authorization.

## Telegram UI conventions

Follow these rules when adding user-facing Telegram UI:

1. Use compact Indonesian screen titles in uppercase, emoji section markers, and a consistent divider (`━━━━━━━━━━━━━━━━━━━━`). Present one concise instruction per screen.
2. Prefer `InlineKeyboard` callbacks for navigation and actions. Keep callback data short, namespaced, and predictable: `settings:open`, `timezone:set:<IANA-zone>`, `admin:home`, `admin:list:<status>:<page>`, `admin:user:<id>:<status>:<page>`, and `admin:action:<action>:<id>:<status>:<page>`.
3. Render a screen with `editMessageText(..., { reply_markup })` when navigating an existing menu. Use `reply` for command entry points and notifications. Every callback must answer using `answerCallbackQuery`, including denied/error paths.
4. Re-check private-chat, account status, and permissions inside every callback handler. Do not trust callback data supplied by Telegram clients. Use the application service for validation, not UI-only checks.
5. Include a clear back/navigation button. Paginate potentially unbounded account/request lists; do not place an entire user list in one Telegram message.
6. Keep screens and button labels short enough for Telegram. Do not put secrets, access tokens, or sensitive details in callback data.
7. Keep presentation handlers under `src/presentation/telegram`, business rules in `src/application`, shared types in `src/domain`, and persistence in `src/infrastructure`.

## CLI logger

Use `logger` from `src/infrastructure/logging/logger.ts` (`trace`, `debug`, `info`, `warn`, `error`, `fatal`) rather than `console.*`. Each line has a timestamp, level badge, process ID, and message; ANSI color is enabled in TTY terminals and omitted for redirected output. Error/fatal output goes to stderr. Optional details are JSON-serialized, and `Error` objects include their stack. Do not log bot tokens, message contents, or other secrets.

## Layout

```text
src/
  application/       User use cases and repository port
  config/            Environment configuration
  domain/            User states, permissions, and domain types
  infrastructure/    SQLite repository, migration, and logger
  presentation/      grammY commands, menus, and callbacks
  main.ts            Composition, lifecycle, and startup

db/migrations/       Single initial schema
```
