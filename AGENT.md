# Project instructions

- Keep this repository a minimal Telegram bot boilerplate.
- Use TypeScript, pnpm, grammY, and SQLite. Keep changes within this repository.
- Preserve the domain/application/infrastructure/presentation boundaries.
- Keep database schema changes in the single initial migration until an explicit requirement calls for upgrade migrations.
- Follow Telegram screen, InlineKeyboard callback, Indonesian/English localization, navigation, and authorization conventions in `ARCHITECTURE.md` and `README.md`; add user-facing strings to both locales.
- Add user-facing commands/callbacks in `src/presentation/telegram`, but enforce permissions and state transitions in `UserService`.
- Use the TTY-pretty logger in `src/infrastructure/logging/logger.ts`; do not use `console.*` or log secrets/user message bodies.
- Keep settings such as time zone scoped to the user. Bootstrap only the configured super administrator; grant other moderator access explicitly through the super-admin flow.
- Never store tokens or secrets in source, documentation, or committed files.
- The configured `TELEGRAM_SUPERADMIN_ID` is the only account bootstrapped as verified; do not promote an arbitrary first user.
- Run `pnpm check` after code changes and report any failures accurately.
