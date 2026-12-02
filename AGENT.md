# Project instructions

- Keep this repository a minimal, generic Telegram bot boilerplate.
- Use TypeScript, pnpm, grammY, and SQLite. Keep changes within this repository.
- Preserve the domain/application/infrastructure/presentation boundaries.
- Keep database schema changes in the single initial migration until an explicit requirement calls for upgrade migrations.
- User-facing text must support Indonesian and English. Store translations in `src/presentation/telegram/locales/id.json` and `en.json`, with matching keys; keep `i18n.ts` as the typed lookup layer.
- Only register `/start` and `/cancel` as bot commands. Admin and settings capabilities must be reached through authorized inline menus, not additional slash commands.
- `/cancel` must clear only an operation that is actually awaiting user input. Register any conversational input state explicitly and ensure it is scoped to the Telegram user.
- Add user-facing commands/callbacks in `src/presentation/telegram`, but enforce permissions and state transitions in `UserService`.
- Use the TTY-pretty logger in `src/infrastructure/logging/logger.ts`; do not use `console.*` or log secrets/user message bodies.
- Keep settings such as time zone scoped to the user. Bootstrap only the configured super administrator; grant other moderator access explicitly through the super-admin flow.
- Never store tokens or secrets in source, documentation, or committed files.
- The configured `TELEGRAM_SUPERADMIN_ID` is the only account bootstrapped as verified; do not promote an arbitrary first user.
- Run `pnpm check` after code changes and report any failures accurately.
