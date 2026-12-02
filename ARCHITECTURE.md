# Architecture and Telegram UI

This project is a generic private-chat Telegram bot boilerplate. Do not add product-specific integrations to its foundational account, settings, or administration flows.

## Layer boundaries

- `src/domain`: framework-independent account, status, permission, and audit types.
- `src/application`: registration, authorization, moderation, role, and setting use cases. Enforce invariants here, not just in callback handlers.
- `src/application/ports`: persistence contract consumed by application services.
- `src/infrastructure/sqlite`: SQLite connection, repository, and the initial schema.
- `src/infrastructure/logging`: timestamped TTY-pretty CLI logger. Use `logger.debug/info/warn/error`; never log secrets or message bodies.
- `src/presentation/telegram`: grammY commands, InlineKeyboard screens, callback navigation, and chat-specific authorization checks.
- `src/main.ts`: composition root, command setup, long polling lifecycle, and shutdown.

## Telegram screen and InlineKeyboard conventions

- Support Indonesian and English using per-user language preference. Keep UI copy in `src/presentation/telegram/i18n.ts`; when adding a screen or action, add both translations. Use a concise uppercase title, suitable emoji, the divider `━━━━━━━━━━━━━━━━━━━━`, and one short instruction.
- Use `InlineKeyboard` for settings, menus, paged lists, and confirmations. Namespaced callback data should follow existing patterns (`settings:open`, `timezone:set:<zone>`, `admin:home`, `admin:pending:<page>`, `admin:list:<status>:<page>`, `admin:user:<id>:<status>:<page>`, `admin:action:<action>:<id>:<status>:<page>`). Callback payloads are untrusted, compact, and contain no secrets.
- Use `editMessageText` when moving between inline screens; use `reply` for command entry points. Always call `answerCallbackQuery`, even after denial or errors.
- Validate private chat, verified account status, and permission in every callback. A hidden button is not an access control. Route important decisions through `UserService`, which performs domain authorization and state validation.
- Include a back button, paginate user/request lists, and keep text/buttons comfortably within Telegram limits.
- Keep presentation-only formatting out of the domain/application layers.

## Account and access flow

`/start` registers new accounts as `pending`, creates a verification request, and refreshes Telegram profile metadata on subsequent starts. A rejected user can re-register as pending. Only the configured `TELEGRAM_SUPERADMIN_ID` is bootstrapped as verified and linked with the seeded `super_admin` role. Normal users receive no admin permissions by default.

The super administrator can grant/revoke the seeded `moderator` role to a verified account through the Admin Panel or `/grantmod <verified_telegram_id>` and `/revokemod <telegram_id>`. Its permissions are seeded centrally in the initial migration. Application service checks status and permissions for each moderation action; the configured super administrator cannot be moderated. Approve, reject, revoke verification, block, unblock, and role changes are audited. Unblocking deliberately returns the account to pending so a second approval is necessary.

The Admin Panel is private-chat-only and paginates verification requests and user lists under Pengguna (active, pending, rejected, and blocked). The super administrator can inspect roles and permissions and toggle moderator permissions; prevent removing verification-read access from roles assigned to verified users. Only the super administrator receives process controls. Restart restarts grammY long polling in the current process; shutdown stops polling and closes SQLite, while a supervisor (if used) owns process restarts.

## Settings

The **Pengaturan** menu contains **Zona Waktu** and conditionally **Admin Panel**. IANA time-zone values are validated via `Intl.DateTimeFormat` and stored per user in `user_settings`, defaulting to `Asia/Jakarta`.

## Initial database

`db/migrations/20261202000000_initial_schema.sql` is the sole migration and source of the initial schema: accounts and verification requests, roles/permissions, per-user settings, and moderation/role audit tables. Do not create incremental migrations for a clean boilerplate; update this one initial schema when it is appropriate. SQLite stores the applied initial-schema version in `schema_migrations`; an incompatible database is reported rather than silently reinterpreted.

## Running and checks

Copy `.env.example` to `.env`, set `BOT_TOKEN` and numeric `TELEGRAM_SUPERADMIN_ID`, then run `pnpm install` and `pnpm dev`. Use `pnpm check` for typecheck, tests, lint, and format validation. The app supports `LOG_LEVEL=debug|info|warn|error` and `DATABASE_PATH`.
