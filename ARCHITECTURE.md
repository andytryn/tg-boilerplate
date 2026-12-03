# Architecture and Telegram UI

This is a generic private-chat Telegram bot boilerplate. Keep the foundational account, settings, and administration flows product-agnostic.

## Layer boundaries

- `src/domain`: framework-independent account, status, permission, and audit types.
- `src/application`: registration, authorization, moderation, role, and settings use cases. `UserService` is the shared compatibility/application facade; access and protected list queries are in `UserAccessService`, and role/permission catalog management and assignment are in `UserCatalogService`. Enforce invariants here, not only in callback handlers.
- `src/application/ports`: persistence contracts consumed by application services.
- `src/infrastructure/sqlite`: SQLite connection, account repository, role/catalog repository, user-settings repository, and migration runner. `SqliteUserRepository` composes `SqliteRoleRepository` and `SqliteUserSettingsRepository` over the same database connection while preserving `UserRepository`.
- `src/infrastructure/logging`: timestamped TTY-pretty CLI logger. Use `logger`; do not use `console.*`, log secrets, or log message bodies.
- `src/infrastructure/scheduler`: process-local recurring jobs for watcher and background-task use cases. Jobs receive an abort signal, do not overlap themselves, and should be idempotent.
- `src/presentation/telegram`: grammY command handlers, InlineKeyboard screens, callback navigation, private-chat checks, notification delivery, and presentation formatting.
- `src/presentation/telegram/locales`: Indonesian and English JSON translations. Keep both files' keys in sync.
- `src/presentation/telegram/i18n.ts`: typed JSON locale lookup and placeholder interpolation.
- `src/presentation/telegram/admin/` and `src/presentation/telegram/settings/`: cohesive Admin Panel and Settings screens, keyboards, input flows, feature callback handlers, and their composition; `admin-menu.ts` and `settings-menu.ts` remain compatibility facades.
- `src/main.ts`: composition root, Telegram command registration, scheduler job registration/start, long-polling lifecycle, and graceful shutdown.

## Dependency and module boundaries

Keep the current layered architecture; do not introduce CQRS buses, a DI container, microservice-oriented vertical slices, or extra abstraction layers by default. Add structure only when a real use case benefits from it.

Dependencies point inward: presentation may call application services; application may depend on domain types and application ports; infrastructure implements ports and may depend on domain/application contracts. Domain code must not import grammY, SQLite, environment configuration, logging, or other infrastructure. The composition root (`src/main.ts`) wires concrete implementations. Avoid circular dependencies and imports that bypass a layer's public contract.

A module/file should have one cohesive reason to change. Split a file when it starts owning multiple distinct responsibilities, when a change routinely affects unrelated sections, or when the behavior is hard to test in isolation. Group extracted code by capability/use case, not by arbitrary line-count targets; avoid both god files and one-function-per-file fragmentation. Keep related tests close to their source as `*.spec.ts`.

Application use cases stay in the application layer but are divided by capability: `UserAccessService` owns verified permission checks, menu/list/detail access and protected user-list queries; `UserCatalogService` owns role/permission CRUD, role-permission changes and role assignment; `UserService` preserves the established API and delegates catalog operations. In SQLite, `SqliteRoleRepository` owns role, permission, and user-role persistence, while `SqliteUserSettingsRepository` owns language and time-zone preferences; `SqliteUserRepository` composes both and continues implementing the shared `UserRepository` port. The adapters use the same SQLite connection so database safeguards remain effective. Keep authorization invariants in application services rather than relying on presentation visibility.

The Telegram Admin Panel is organized in `src/presentation/telegram/admin/`: `users.ts` and `home.ts` build screens; `catalog.ts` and `catalog-input.ts` handle role/permission catalogs and conversational input; `formatting.ts`, `keyboards.ts`, and `shared.ts` provide cohesive presentation helpers; feature-specific `*-handlers.ts` modules register callbacks; `index.ts` composes those registrations. Telegram-wide notification delivery lives in `presentation/telegram/notifications.ts`; HTML escaping and aligned account formatting live in `telegram-formatting.ts`. `shared.ts` preserves compatibility exports alongside private-chat and status-message helpers. Settings is organized in `src/presentation/telegram/settings/`: `screens.ts` and `keyboards.ts` render settings screens, `callback-handlers.ts` and `admin-handler.ts` register navigational callbacks, `timezone-input.ts` owns the user-scoped custom time-zone flow, and `index.ts` composes handlers and cancellation. `admin-menu.ts` and `settings-menu.ts` remain small compatibility facades for existing imports. Keep permission checks and business state transitions in application services; presentation handlers still validate private chat and callback context and render localized feedback. The feature `index.spec.ts` files protect handler wiring and ensure callback routes are registered only once, while the top-level menu specs cover presentation helpers. Preserve callback identifiers and observable behavior when extending these modules. Do not split a cohesive repository or service solely because it is longer than another file.

## Data and code consistency

- Use `camelCase` for TypeScript properties and variables, `PascalCase` for types/classes, `UPPER_SNAKE_CASE` for environment keys, and `snake_case` for SQLite tables/columns. Convert database row shapes to domain/application shapes at the repository boundary; do not leak raw SQLite rows into presentation code.
- Keep Telegram IDs numeric in TypeScript and SQLite `INTEGER`. Treat callback data and Telegram updates as untrusted input: parse, validate, and authorize them at the presentation/application boundary before use. Do not rely on TypeScript casts as runtime validation.
- Store timestamps as UTC ISO-8601 values. Keep user time zones as preferences used only for display; do not persist localized date strings or infer a user's zone from server locale.
- Represent absent nullable database values as `null` in domain-facing TypeScript types. Use optional properties only when the shape genuinely may omit a field, and normalize consistently at the repository boundary.
- Parameterize SQL values; never interpolate user-provided values into SQL. Keep multi-statement persistence changes atomic in SQLite transactions, and enforce state/permission invariants in application services as well as database constraints where appropriate.
- Keep translations in both locale files with matching keys; use the typed i18n helper instead of embedding user-facing copy in handlers.
- Use strict types and narrow `unknown` at boundaries. Avoid `any`, unchecked input casts, duplicated conversion/formatting logic, magic strings for shared domain concepts, and broad catch blocks that hide actionable errors.
- Follow Biome formatting/linting and existing kebab-case file naming. Prefer small, intention-revealing functions and early validation; extract shared helpers only when reuse or clear responsibility boundaries justify them.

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

`/start` registers new accounts as `pending`, assigns the built-in `users` role, creates a verification request, and refreshes Telegram profile metadata. The `users` role grants access to Settings, time-zone, and language after verification, but no Admin Panel permissions. Each ordinary account has exactly one active role: assigning a custom role replaces `users` or the previous custom role, while revoking the active custom role restores `users`. An existing-database migration normalizes previous multiple-role assignments. Pending accounts remain restricted until approved. A rejected user can start again to create a fresh pending request; a blocked account remains blocked. Only the configured `TELEGRAM_SUPERADMIN_ID` is bootstrapped as verified and linked to the seeded `super_admin` role.

Moderation and role management are performed through the authorized Admin Panel. Application service checks status and permissions for every state change; the configured super administrator cannot be moderated. Approve, reject, revoke verification, block, unblock, request deletion, and role changes are audited. Deleting a verification request removes only its pending request row; the account remains pending and can apply again through `/start`. Unblocking returns an account to pending so fresh approval is required.

When an account is approved, send the user a localized, friendly confirmation with a clear next step to send `/start` and open the main menu.

The private-chat-only Admin Panel uses independent permissions for the panel, Users, each account-list category, account details and role assignment, Roles and its detail/input screens, Permissions and its detail/input screens, and Bot Settings. Settings and its time-zone/language submenus also have separate permissions. Restart and shutdown each require their own action permission in addition to access to the Bot Settings and Admin Panel menus. Menu visibility and every callback/service operation enforce these permissions. `super_admin` receives every permission, including permissions created later. The configured super administrator can attach permissions to custom roles to configure access dynamically.

### Permission hierarchy and implementation checklist

| Area                           | Parent permission(s)                                | Independent screen/action permissions                                                                                                                                        |
| ------------------------------ | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Settings                       | —                                                   | `settings:panel`; then `settings:timezone` and `settings:language` independently                                                                                             |
| Admin Panel                    | `admin:panel`                                       | `admin:users`, `admin:roles`, `admin:permissions`, `admin:bot`                                                                                                               |
| Account lists                  | `admin:panel` + `admin:users`                       | `admin:users:active`, `admin:users:pending`, `admin:users:rejected`, `admin:users:blocked`                                                                                   |
| Account details and moderation | `admin:panel` + `admin:users` + `verification:read` | `admin:users:detail` plus the target account's list permission; moderation also needs the action permission (`verification:verify`, `verification:reject`, or `users:block`) |
| Role assignment                | Account-detail requirements above                   | `admin:users:role-assignment`; only the configured super administrator may assign roles, and the target must be verified                                                     |
| Role catalog                   | `admin:panel` + `admin:roles`                       | `admin:roles:detail` for role detail/permission changes; `admin:roles:input` for create/edit/delete                                                                          |
| Permission catalog             | `admin:panel` + `admin:permissions`                 | `admin:permissions:detail` for permission details; `admin:permissions:input` for create/edit/delete                                                                          |
| Bot controls                   | `admin:panel` + `admin:bot`                         | `bot:restart` and `bot:shutdown` are distinct and each requires confirmation                                                                                                 |

Treat the table as a permission checklist whenever adding or changing a screen, submenu, callback, or sensitive operation. A child must pass both its parent checks and its own specific checks in the visible keyboard, callback handler, and application service; do not rely on hidden buttons or callback data as authorization. Keep management of roles/permissions and assignment of account roles restricted to the configured super administrator. When adding a permission, add its typed domain constant and seed in the existing permissions table migration as a uniquely identified section, verify the super-admin grant (including its future-permission trigger), and write specs for allowed and denied paths. Update the table and the matching README/AGENT guidance when changing the model.

The Admin Panel groups paginated account lists under **Users** (active, pending, rejected, blocked), each controlled separately from account-detail/moderation access and role assignment. The configured super administrator can create, edit, and delete custom roles and permissions, attach permissions to roles, and grant/revoke roles on verified accounts. The configured `super_admin` role and built-in permissions are protected, and `super_admin` cannot be assigned manually. `super_admin` and `users` are the seeded roles. Ordinary accounts receive `users` at registration; after verification this role grants Settings, time-zone, and language access, but no Admin Panel permissions. Each ordinary account has one active role: assigning a custom role replaces its current role, revoking that role restores `users`, and existing databases are normalized by migration. Additional roles use the same database-ID-based CRUD and assignment flow; role-management permission remains restricted to the configured super administrator. Catalog names are validated in the application service. Restart restarts grammY long polling in the current process. Shutdown stops polling and closes SQLite; a process supervisor, if present, is responsible for restarting the process.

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
