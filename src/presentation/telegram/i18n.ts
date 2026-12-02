import type { Language } from "../../domain/user.js";
import en from "./locales/en.json" with { type: "json" };
import id from "./locales/id.json" with { type: "json" };

export type TranslationKey = keyof typeof id;

const locales: Record<Language, typeof id> = { id, en };

export function t(
  language: Language,
  key: TranslationKey,
  variables: Record<string, string | number> = {},
): string {
  return locales[language][key].replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    String(variables[name] ?? placeholder),
  );
}
