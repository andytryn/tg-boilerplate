# Project instructions

- Keep this repository a minimal, generic Telegram bot boilerplate.
- Use TypeScript, pnpm, grammY, and SQLite. Keep changes within this repository.
- Preserve the domain/application/infrastructure/presentation boundaries.
- Keep the initial database schema consolidated in `db/migrations/20261202000000_initial_schema.sql`, organized with clear section comments. Preserve startup compatibility for already-created databases in infrastructure code rather than adding SQL files unless an explicit requirement calls for versioned upgrades.
- User-facing text must support Indonesian and English. Store translations in `src/presentation/telegram/locales/id.json` and `en.json`, with matching keys; keep `i18n.ts` as the typed lookup layer. Keep messages friendly, concise, and scannable on mobile; use spacing rather than decorative divider lines.
- Only register `/start` and `/cancel` as bot commands. Admin and settings capabilities must be reached through authorized inline menus, not additional slash commands.
- `/cancel` must clear only an operation that is actually awaiting user input. Register any conversational input state explicitly and ensure it is scoped to the Telegram user.
- Add user-facing commands/callbacks in `src/presentation/telegram`, but enforce permissions and state transitions in `UserService`.
- Use the TTY-pretty logger in `src/infrastructure/logging/logger.ts`; do not use `console.*` or log secrets/user message bodies.
- Keep settings such as time zone scoped to the user. Bootstrap only the configured super administrator; grant other moderator access explicitly through the super-admin flow.
- Background jobs belong in `src/infrastructure/scheduler` and should be registered from `src/main.ts`, not from presentation handlers. Prefer one `Scheduler` instance with multiple distinctly named jobs when they share a lifecycle. Multiple instances are supported for independent job groups, but the composition root must start and stop every instance before closing shared resources. Scheduler state is process-local: do not treat multiple instances as distributed coordination or durable queues.
- Scheduled job intervals are delays after each completed run; jobs in one scheduler may run concurrently with each other, but an individual job never overlaps itself. Jobs must handle their `AbortSignal`, be safe to retry/idempotent where possible, and avoid logging secrets or user message contents. Use a shared queue/lock or external scheduler for multi-replica single-execution requirements.
- Never store tokens or secrets in source, documentation, or committed files.
- The configured `TELEGRAM_SUPERADMIN_ID` is the only account bootstrapped as verified; do not promote an arbitrary first user.
- Keep `README.md`, `ARCHITECTURE.md`, and this file relevant to actual behavior; ensure the README project tree lists existing source, test, and migration files accurately.
- Run `pnpm check` after code changes and report any failures accurately.
