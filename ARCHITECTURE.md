# Architecture and Telegram UI

This is a generic private-chat Telegram bot boilerplate. Keep the foundational account, settings, and administration flows product-agnostic.

## Layer boundaries

- `src/domain`: framework-independent account, status, permission, and audit types.
- `src/application`: registration, authorization, moderation, role, and settings use cases. Enforce invariants here, not only in callback handlers.
- `src/application/ports`: persistence contracts consumed by application services.
- `src/infrastructure/sqlite`: SQLite connection, repository, and migration runner.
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
- Use concise titles, suitable emoji, clear spacing, and short instructions. Avoid decorative divider lines; keep messages easy to scan on mobile.
- Use `InlineKeyboard` for settings, menus, paged lists, and confirmations. Namespace callbacks consistently, e.g. `settings:open`, `timezone:set:<zone>`, `admin:home`, `admin:pending:<page>`, and `admin:action:<action>:<id>:<status>:<page>`. Callback payloads are untrusted, compact, and contain no secrets.
- Use `editMessageText` to navigate an existing inline screen and `reply` for command entry points and conversational prompts. Always answer callbacks with `answerCallbackQuery`, including denial/error paths.
- Validate private chat, account status, and permissions in every callback. A hidden button is not access control. Route important decisions through `UserService`.
- Include a back button, paginate potentially unbounded account/request lists, and keep messages and buttons within Telegram limits.
- Keep presentation-only formatting out of the domain and application layers.

## Account and access flow

`/start` registers new accounts as `pending`, creates a verification request, and refreshes Telegram profile metadata. A rejected user can start again to create a fresh pending request; a blocked account remains blocked. Only the configured `TELEGRAM_SUPERADMIN_ID` is bootstrapped as verified and linked to the seeded `super_admin` role. Normal users do not receive admin permissions by default.

Moderation and role management are performed through the authorized Admin Panel. Application service checks status and permissions for every state change; the configured super administrator cannot be moderated. Approve, reject, revoke verification, block, unblock, request deletion, and role changes are audited. Deleting a verification request removes only its pending request row; the account remains pending and can apply again through `/start`. Unblocking returns an account to pending so fresh approval is required.

When an account is approved, send the user a localized, friendly confirmation with a clear next step to send `/start` and open the main menu.

The private-chat-only Admin Panel groups paginated account lists under **Users** (active, pending, rejected, blocked). The super administrator can inspect roles and permissions and change moderator permissions, subject to safeguards in the application layer. Only the super administrator gets process controls. Restart restarts grammY long polling in the current process. Shutdown stops polling and closes SQLite; a process supervisor, if present, is responsible for restarting the process.

## Settings

The Settings menu contains time-zone and language choices, plus Admin Panel access for authorized users. IANA time zones are validated through `Intl.DateTimeFormat` and stored per user in `user_settings`, defaulting to `Asia/Jakarta`. The custom time-zone input is the current conversational flow handled by `/cancel`.

## Background jobs and watchers

Register recurring work in `src/main.ts` with a `Scheduler` before calling `start()`. The default composition uses one instance; add jobs to it by name when they share the same lifecycle. A single instance can own multiple jobs: each job gets its own timer, so different jobs may run concurrently, while one job never overlaps itself. Its interval is a delay after that job's completed run. Failures are logged and later runs continue.

Use multiple `Scheduler` instances only to separate job groups when they need independent lifecycle ownership, startup, or shutdown handling. Each instance has its own job registry, timers, and abort signal; names must be unique only within that instance. The composition root must start every instance and stop all of them with `Promise.all` during graceful shutdown, before closing resources the jobs may use (such as SQLite). Stopping one instance does not stop another. Long-running jobs should observe the provided `AbortSignal`, use idempotent effects, and avoid logging secrets or user message contents.

Scheduler instances are process-local and in-memory. Multiple bot replicas each run all their configured scheduler instances and jobs, so multiple instances do not provide distributed coordination. Use a shared queue/lock or external scheduler when jobs need single-execution guarantees across replicas or must survive process restarts.

## Database migrations

Keep exactly one SQL file per database table in `db/migrations/`, named `YYYYMMDDHHMMSS_create_<table_name>.sql`, for example `20261202000001_create_users.sql`. The 14-digit timestamp prefix establishes deterministic dependency order; give every new table its own new SQL file. This includes `schema_migrations`, which stores applied migration IDs.

Each file owns exactly one table: its `CREATE TABLE`, indexes, table-specific seed data, and every subsequent `ALTER TABLE` or other schema/data migration affecting that table belong in that same file. Do not put changes to another table in the file. For cross-table setup such as role-permission seeds, place the seed in the file for the table receiving those rows. Maintain file order for foreign-key and seed dependencies.

Split each file into uniquely named sections using `-- migration: <id>` headers. The runner records `<filename-without-extension>:<id>` in `schema_migrations` in the same transaction as the SQL, and skips sections already applied. Once a section has been applied, do not edit or remove it; append a new uniquely named section to that table's file for a follow-up change, so existing databases receive it exactly once. New tables get a new file; changes to an existing table do not create another migration file. Use additive, data-preserving changes where possible, and include any required backfill in the owning table's section.

## Mandatory tests for production code

Every production-code change in every layer—domain, application, infrastructure, presentation, configuration, and startup—must include or update a relevant `*.spec.ts` file that exercises the changed behavior. This is mandatory for features, bug fixes, refactors, and other behavior changes; do not complete code work without the test. Cover relevant success, failure, and boundary cases. For database migrations, test against SQLite, including resulting schema/data, safe reruns, and preservation of existing data when upgrading. Run focused specs during development and `pnpm check` before completing the change. Documentation-only changes do not require a spec.

## Running and checks

Copy `.env.example` to `.env`, set `BOT_TOKEN` and numeric `TELEGRAM_SUPERADMIN_ID`, then run `pnpm install` and `pnpm dev`. Use `pnpm check` for typecheck, tests, lint, and formatting validation. Configuration includes `LOG_LEVEL` and `DATABASE_PATH`.
