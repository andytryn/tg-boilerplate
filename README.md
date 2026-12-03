<div align="center">
  <h1>Telegram Bot Boilerplate</h1>
  <p>A production-minded starter for private-chat Telegram bots, built with TypeScript, grammY, and SQLite.</p>
  <p>
    <a href="https://github.com/andytryn/tg-boilerplate/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/andytryn/tg-boilerplate?style=for-the-badge&logo=github&label=Stars&color=181717"></a>
    <a href="https://github.com/andytryn/tg-boilerplate/issues"><img alt="GitHub issues" src="https://img.shields.io/github/issues/andytryn/tg-boilerplate?style=for-the-badge&logo=github&label=Issues&color=8957e5"></a>
    <a href="https://nodejs.org/"><img alt="Node.js 22.13 or newer" src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933.svg?style=for-the-badge&logo=nodedotjs&logoColor=white"></a>
    <a href="https://www.typescriptlang.org/"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-typed%20JavaScript-3178C6.svg?style=for-the-badge&logo=typescript&logoColor=white"></a>
    <a href="https://grammy.dev/"><img alt="grammY Telegram framework" src="https://img.shields.io/badge/grammY-Telegram%20framework-009373.svg?style=for-the-badge"></a>
    <a href="https://www.sqlite.org/"><img alt="SQLite" src="https://img.shields.io/badge/SQLite-persistence-003B57.svg?style=for-the-badge&logo=sqlite&logoColor=white"></a>
    <a href="https://pnpm.io/"><img alt="pnpm 12" src="https://img.shields.io/badge/pnpm-12-F69220.svg?style=for-the-badge&logo=pnpm&logoColor=white"></a>
  </p>
</div>

A clean, product-agnostic starter with account registration and moderation, a role-based Admin Panel, user-specific time-zone settings, process controls, a CLI logger, and table-scoped SQL migrations.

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

## Architecture and clean-code conventions

- Keep the existing domain/application/infrastructure/presentation layers and let dependencies point inward. Presentation calls application services; application depends on domain types and ports; infrastructure implements those ports; `src/main.ts` wires concrete components. Keep the domain independent of grammY, SQLite, environment configuration, and logging.
- Keep each module cohesive. Split files when they own distinct responsibilities, unrelated changes repeatedly touch the same file, or behavior is difficult to test independently—not just to meet a line-count target. Avoid both god files and excessive one-function-per-file fragmentation. Extract incrementally and preserve observable behavior.
- Use `camelCase` in TypeScript and `snake_case` for SQLite names. Map SQLite rows into domain/application types in repository adapters. Keep Telegram IDs numeric, validate callback/update data at runtime, and never rely on a type assertion as validation.
- Persist timestamps as UTC ISO-8601. Apply a user's time zone only for display. Represent nullable persisted values consistently as `null` in domain-facing types.
- Parameterize SQL values and use SQLite transactions for atomic multi-step writes. Enforce authorization and state transitions in application services. Keep translations synchronized across Indonesian and English locale files and use the typed i18n helper.
- Follow strict TypeScript and Biome conventions; prefer clear, focused functions and avoid `any`, duplicate conversions, unnecessary abstractions, and swallowed errors.

## Required tests for code changes

Every change to production code must include or update a relevant `*.spec.ts` test, across all project layers: domain, application, infrastructure, presentation, configuration, and startup. This requirement applies to new features, bug fixes, refactors, and behavior changes; cover relevant success, failure, and boundary cases. Do not consider a code change complete until its spec and `pnpm check` pass. Database migration specs must run against SQLite and verify schema/data, safe reruns, and preservation of existing data during upgrades. Documentation-only changes do not require a spec.

Database migrations live in `db/migrations/`, with exactly one SQL file per table, named `YYYYMMDDHHMMSS_create_<table_name>.sql` (for example, `20261202000001_create_users.sql`). A new table gets a new file. Any later `ALTER TABLE`, index, seed, or data change for an existing table must be appended to that table's file as a uniquely named `-- migration: <id>` section; do not make another SQL file for an existing table's changes. Never edit or remove an applied section. The runner records each file/section ID in `schema_migrations` and applies it once transactionally, so existing databases are upgraded without losing data. Runtime database files are local and ignored by Git.

## Background jobs (scheduler / watcher)

A lightweight process-local scheduler is available at `src/infrastructure/scheduler/scheduler.ts`. Register jobs in `src/main.ts` before `scheduler.start()`:

```ts
scheduler.register({
  name: "example watcher",
  intervalMs: 60_000,
  run: async (signal) => {
    if (signal.aborted) return;
    // Check for application changes and perform the required work.
  },
});
```

Jobs run once after their configured interval and are scheduled again only after that job's prior run finishes, so a job never overlaps itself. Different jobs within one scheduler may run concurrently. A job failure is logged and does not prevent later runs. Shutdown aborts that scheduler's shared `AbortSignal`, clears its pending timers, and waits for its active jobs; long-running jobs should observe the signal and finish promptly. Use idempotent operations, and do not put secrets or message contents in job logs.

### One scheduler or multiple?

Start with **one scheduler and multiple named jobs** when jobs belong to the same process lifecycle. Use **multiple `Scheduler` instances** only when you want separate job groups—for example, different subsystems, startup timing, or shutdown ownership. Every instance must be started and stopped by the composition root (`src/main.ts`); stopping one instance does not stop another. Job names only need to be unique within their own instance.

Example composition for two independently managed groups (replace the existing single `scheduler` setup in `src/main.ts` if you need this arrangement):

```ts
const accountScheduler = new Scheduler(logger);
const cleanupScheduler = new Scheduler(logger);

accountScheduler.register({
  name: "account watcher",
  intervalMs: 30_000,
  run: async (signal) => {
    if (signal.aborted) return;
    // Check account-related state.
  },
});

cleanupScheduler.register({
  name: "cleanup watcher",
  intervalMs: 5 * 60_000,
  run: async (signal) => {
    if (signal.aborted) return;
    // Run cleanup-related work.
  },
});

const schedulers = [accountScheduler, cleanupScheduler];
for (const scheduler of schedulers) scheduler.start();

// In graceful shutdown, before closing shared resources such as SQLite:
await Promise.all(schedulers.map((scheduler) => scheduler.stop()));
```

The current boilerplate composition creates one scheduler by default; no sample watcher jobs are enabled. Each instance is in-memory and runs in every bot process. Multiple bot replicas therefore run duplicate jobs regardless of how many scheduler instances each replica owns. Use a shared queue/lock or external scheduler for distributed single-execution guarantees or jobs that must survive restarts.

## Telegram commands

The bot registers only two commands in Telegram’s command menu:

- `/start` registers the user or opens the main menu.
- `/cancel` cancels a pending input operation, if one is active.

Settings, user moderation, role and permission management, and process controls are accessed through inline menus; they do not have slash-command entry points. The configured super administrator can create, edit, and delete custom roles and permissions, attach permissions to roles, and grant/revoke roles on verified accounts. Built-in roles and permissions remain protected. `/cancel` cancels a pending time-zone or catalog input flow.

## Built-in account and admin flow

- `/start` registers new users with `pending` status, assigns the built-in `users` role, or refreshes their profile. The default `users` role grants the Settings panel, time-zone, and language permissions, but no Admin Panel permissions. Pending accounts cannot access these features until verified; approval is required before normal bot features are available. A rejected user who starts again creates a new pending verification request. A blocked user remains blocked. New and reopened verification requests notify verified accounts with the relevant permissions by private message; inline Verify, Reject, Block, and Delete request buttons are shown only when the recipient has the corresponding permission. Delete request removes only the pending request, keeps the account pending, and allows the user to reapply with `/start`.
- When a request is approved, the user receives a localized congratulatory message with clear next steps to send `/start` and open the main menu.
- Only the exact account configured in `TELEGRAM_SUPERADMIN_ID` is bootstrapped as verified with the `super_admin` role. Other users never receive admin privileges implicitly.
- The verified user opens **Settings** from the `/start` inline keyboard. Settings include per-user time-zone and language choices; the time zone defaults to `Asia/Jakarta`. The time-zone menu offers common zones and a custom IANA time-zone input.
- Each top-level menu, account-list category, account detail/role assignment, role and permission detail/input screen, and bot action has its own built-in permission. These include `settings:panel`, `settings:timezone`, `settings:language`, `admin:panel`, `admin:users`, `admin:users:active`, `admin:users:pending`, `admin:users:rejected`, `admin:users:blocked`, `admin:users:detail`, `admin:users:role-assignment`, `admin:roles`, `admin:roles:detail`, `admin:roles:input`, `admin:permissions`, `admin:permissions:detail`, `admin:permissions:input`, `admin:bot`, `bot:restart`, and `bot:shutdown`. Parent-menu and child-screen permissions are checked independently in the UI and application services. Settings and Admin Panel entry points are also shown independently when authorized. `super_admin` receives all current permissions; newly created permissions are automatically granted to `super_admin`. The configured super administrator can attach permissions to custom roles so access can be configured dynamically.
- Authorized administrators can open **Admin Panel**. Account categories are grouped under **Users** with paginated lists and account details. The configured super administrator manages **Roles** and **Permissions**. These support CRUD for custom roles and permissions; role details show permission state, and verified-account details let the super administrator grant/revoke roles. The `super_admin` and `users` roles are seeded. Only the configured administrator receives `super_admin`; ordinary users receive `users` on registration; after verification it grants Settings, time-zone, and language access, but no Admin Panel permissions. The configured `super_admin` role and built-in permissions are protected from assignment edits, deletion, or key changes. Additional roles are created and assigned explicitly through database-ID-based flows. Role changes are audited with their role names.
- Restart and shutdown each require their own permission (`bot:restart` or `bot:shutdown`) as well as the `admin:bot` and `admin:panel` permissions, and both require confirmation. Restart restarts long polling within the current process. Shutdown stops the bot and closes SQLite; it does not restart a parent process manager.
- Indonesian and English are supported. Users select their display language in Settings. Command descriptions are registered in both languages. Commands and callbacks are accepted in private chats only, and each administrative operation is authorized independently of the menu visibility.

## Telegram UI conventions

1. Use a concise title, clear section spacing, and a short instruction. Keep user-facing messages friendly and easy to scan; avoid decorative divider lines. Localize every user-facing string in both JSON locale files.
2. Prefer `InlineKeyboard` callbacks for navigation and administrative actions. Keep callback data short and namespaced, for example `settings:open`, `timezone:set:<IANA-zone>`, `admin:home`, `admin:list:<status>:<page>`, and `admin:action:<action>:<id>:<status>:<page>`.
3. Use `editMessageText(..., { reply_markup })` to navigate an existing screen and `reply` for command entry points or input prompts. Answer every callback with `answerCallbackQuery`, including denied and error cases.
4. Re-check private-chat, account status, and permissions for every callback. Callback data is untrusted. Give each parent menu and child action its own permission and enforce both in `UserService`, not only by hiding buttons.
5. Include a clear back/navigation button. Paginate potentially unbounded lists.
6. Keep buttons and callback data within Telegram limits. Do not include secrets or sensitive information in callback data.
7. Keep presentation in `src/presentation/telegram`, business rules in `src/application`, shared types in `src/domain`, and persistence in `src/infrastructure`.

## Localization

Translations are stored in `src/presentation/telegram/locales/id.json` and `en.json`. Keep keys synchronized and use `t(language, key, variables)` from `i18n.ts` for typed translation lookup and placeholder interpolation.

## CLI logger

Use `logger` from `src/infrastructure/logging/logger.ts` (`trace`, `debug`, `info`, `warn`, `error`, `fatal`) rather than `console.*`. Log entries include a timestamp, level, process ID, and message. ANSI color is used in TTY terminals; errors and fatal entries go to stderr. Never log bot tokens, message contents, or other secrets.

## Project structure

```text
tg-boilerplate/
├── db/
│   └── migrations/
│       ├── 20261202000000_create_schema_migrations.sql # Tracks applied migration sections
│       ├── 20261202000001_create_users.sql             # Telegram accounts and account status
│       ├── 20261202000002_create_verification_requests.sql # Account verification requests
│       ├── 20261202000003_create_roles.sql              # Admin role definitions and seeded roles
│       ├── 20261202000004_create_permissions.sql        # Permission definitions and seeded permissions
│       ├── 20261202000005_create_user_roles.sql         # User-to-role assignments
│       ├── 20261202000006_create_role_permissions.sql   # Role-to-permission assignments and defaults
│       ├── 20261202000007_create_user_settings.sql      # Per-user language and time-zone settings
│       ├── 20261202000008_create_audit_logs.sql         # Moderation audit history and its upgrades
│       └── 20261202000009_create_role_audit_logs.sql    # Role-change audit history
├── src/
│   ├── application/
│   │   ├── ports/
│   │   │   └── user-repository.ts             # Persistence contract
│   │   ├── user-service.ts                     # Account and authorization use cases
│   │   └── user-service.spec.ts
│   ├── config/
│   │   └── env.ts                              # Environment validation
│   ├── domain/
│   │   └── user.ts                             # User, permission, role, and status types
│   ├── infrastructure/
│   │   ├── logging/
│   │   │   ├── logger.ts                       # CLI logger
│   │   │   └── logger.spec.ts
│   │   ├── scheduler/
│   │   │   ├── scheduler.ts                    # Process-local recurring job runner
│   │   │   └── scheduler.spec.ts
│   │   └── sqlite/
│   │       ├── database.ts                     # SQLite connection and migration startup
│   │       ├── migration-runner.ts             # Applies per-table migration sections once
│   │       ├── migration-runner.spec.ts         # Tests migration apply, upgrade, rollback, and rerun behavior
│   │       ├── user-repository.ts              # SQLite persistence adapter
│   │       └── user-repository.spec.ts          # Repository persistence and legacy migration tests
│   ├── presentation/
│   │   └── telegram/
│   │       ├── locales/
│   │       │   ├── en.json                     # English UI strings
│   │       │   └── id.json                     # Indonesian UI strings
│   │       ├── admin-menu.ts                   # Admin, review, role, and process menus
│   │       ├── admin-menu.spec.ts
│   │       ├── bot.ts                          # grammY bot and command wiring
│   │       ├── i18n.ts                         # Typed translation lookup
│   │       ├── settings-menu.ts                # User settings and input handling
│   │       ├── shared.ts                       # Shared Telegram helpers
│   │       └── shared.spec.ts                  # Shared Telegram formatting tests
│   └── main.ts                                 # Composition root and process lifecycle
├── .env.example                                # Environment variable template
├── .gitignore                                  # Local files and build artifacts
├── AGENT.md                                    # Instructions for coding agents
├── ARCHITECTURE.md                             # Layer boundaries and implementation rules
├── biome.json                                  # Lint and formatting configuration
├── package.json                                # Scripts and dependencies
├── pnpm-lock.yaml                              # Locked pnpm dependency versions
├── pnpm-workspace.yaml                         # pnpm workspace settings
├── README.md                                   # Setup and usage guide
└── tsconfig.json                               # TypeScript configuration
```

Runtime files such as `.env`, SQLite database files under `data/`, `node_modules/`, and generated output are local or generated and are intentionally not part of the tracked project tree.
