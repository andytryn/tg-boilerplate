# Architecture and Telegram UI

This is a generic private-chat Telegram bot boilerplate. Keep the foundational account, settings, and administration flows product-agnostic.

## Layer boundaries

- `src/domain`: framework-independent account, status, permission, and audit types.
- `src/application`: registration, authorization, moderation, role, and settings use cases. Enforce invariants here, not only in callback handlers.
- `src/application/ports`: persistence contracts consumed by application services.
- `src/infrastructure/sqlite`: SQLite connection, repository, and initial schema.
- `src/infrastructure/logging`: timestamped TTY-pretty CLI logger. Use `logger`; do not use `console.*`, log secrets, or log message bodies.
- `src/infrastructure/scheduler`: process-local recurring jobs for watcher and background-task use cases. Jobs receive an abort signal, do not overlap themselves, and should be idempotent.
- `src/presentation/telegram`: grammY command handlers, InlineKeyboard screens, callback navigation, and private-chat checks.
- `src/presentation/telegram/locales`: Indonesian and English JSON translations. Keep both files' keys in sync.
- `src/presentation/telegram/i18n.ts`: typed JSON locale lookup and placeholder interpolation.
- `src/main.ts`: composition root, Telegram command registration, scheduler job registration/start, long-polling lifecycle, and graceful shutdown.

## Commands and input cancellation

Only `/start` and `/cancel` are registered with Telegram:

- `/start` registers or refreshes the current account and displays the main menu when the account is verified.
- `/cancel` removes the current user's pending conversational input state if one exists. If there is no active input operation, it replies that nothing is pending.
- Settings and administration are reached through inline keyboards; do not add slash commands for those features.

Model conversational input explicitly in the Telegram presentation layer and scope it by Telegram user ID. A message beginning with `/` must remain available to command handlers while input is pending. Validate and persist input through `UserService`; clear state after success, cancellation, or loss of authorization. Invalid input may leave the operation active so the user can retry or cancel.

## Telegram screen and InlineKeyboard conventions

- Support Indonesian and English from the per-user language preference. Add every new user-facing string to both `locales/id.json` and `locales/en.json`, then access it through `t(language, key, variables)`.
- Use concise screen titles, suitable emoji, the divider `━━━━━━━━━━━━━━━━━━━━`, and one short instruction.
- Use `InlineKeyboard` for settings, menus, paged lists, and confirmations. Namespace callbacks consistently, e.g. `settings:open`, `timezone:set:<zone>`, `admin:home`, `admin:pending:<page>`, and `admin:action:<action>:<id>:<status>:<page>`. Callback payloads are untrusted, compact, and contain no secrets.
- Use `editMessageText` to navigate an existing inline screen and `reply` for command entry points and conversational prompts. Always answer callbacks with `answerCallbackQuery`, including denial/error paths.
- Validate private chat, account status, and permissions in every callback. A hidden button is not access control. Route important decisions through `UserService`.
- Include a back button, paginate potentially unbounded account/request lists, and keep messages and buttons within Telegram limits.
- Keep presentation-only formatting out of the domain and application layers.

## Account and access flow

`/start` registers new accounts as `pending`, creates a verification request, and refreshes Telegram profile metadata. A rejected user can start again to create a fresh pending request; a blocked account remains blocked. Only the configured `TELEGRAM_SUPERADMIN_ID` is bootstrapped as verified and linked to the seeded `super_admin` role. Normal users do not receive admin permissions by default.

Moderation and role management are performed through the authorized Admin Panel. Application service checks status and permissions for every state change; the configured super administrator cannot be moderated. Approve, reject, revoke verification, block, unblock, and role changes are audited. Unblocking returns an account to pending so fresh approval is required.

The private-chat-only Admin Panel groups paginated account lists under **Users** (active, pending, rejected, blocked). The super administrator can inspect roles and permissions and change moderator permissions, subject to safeguards in the application layer. Only the super administrator gets process controls. Restart restarts grammY long polling in the current process. Shutdown stops polling and closes SQLite; a process supervisor, if present, is responsible for restarting the process.

## Settings

The Settings menu contains time-zone and language choices, plus Admin Panel access for authorized users. IANA time zones are validated through `Intl.DateTimeFormat` and stored per user in `user_settings`, defaulting to `Asia/Jakarta`. The custom time-zone input is the current conversational flow handled by `/cancel`.

## Background jobs and watchers

Register recurring work in `src/main.ts` with the scheduler before calling `scheduler.start()`. The interval is a delay after each completed run, and only one run of the same job can be active at a time. Jobs should check their `AbortSignal` around long-running operations, use idempotent effects, and avoid logging secrets or user message contents. Shutdown aborts the signal, clears timers, and awaits active jobs before closing SQLite. This scheduler is process-local; multiple bot replicas each run the same jobs, so distributed locking or a shared queue is required for single-execution guarantees.

## Initial database

`db/migrations/20261202000000_initial_schema.sql` is the sole migration and source for the initial schema: accounts and verification requests, roles/permissions, per-user settings, and moderation/role audit tables. Keep a clean boilerplate's schema in this one migration until upgrade migrations are explicitly needed. Applied schema version is recorded in `schema_migrations`.

## Running and checks

Copy `.env.example` to `.env`, set `BOT_TOKEN` and numeric `TELEGRAM_SUPERADMIN_ID`, then run `pnpm install` and `pnpm dev`. Use `pnpm check` for typecheck, tests, lint, and formatting validation. Configuration includes `LOG_LEVEL` and `DATABASE_PATH`.
