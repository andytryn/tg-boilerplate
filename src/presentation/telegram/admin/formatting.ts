export function isAssignableRoleName(roleName: string): boolean {
  return roleName !== "super_admin" && roleName !== "users";
}
export function parseCatalogInput(text: string): { name: string; description: string } | null {
  const [name, ...descriptionLines] = text.trim().split(/\r?\n/);
  const description = descriptionLines
    .map((line) => line.trim())
    .join("\n")
    .trim();
  if (!name || !description) return null;
  return { name: name.trim(), description };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

export function formatAlignedAccountRows(rows: [string, string][]): string {
  const displayWidth = (value: string): number =>
    [...value].reduce((width, character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      if (codePoint === 0xfe0e || codePoint === 0xfe0f || codePoint === 0x200d) return width;
      return width + (codePoint > 0x2e7f ? 2 : 1);
    }, 0);
  const labelWidth = Math.max(...rows.map(([label]) => displayWidth(label)));
  return rows
    .map(([label, value]) => {
      const padding = " ".repeat(labelWidth - displayWidth(label) + 4);
      const cleanValue = value.replace(/[\r\n\t]+/g, " ").trim();
      return `${label}${padding}${cleanValue}`;
    })
    .join("\n");
}

export function formatAccountDetailText(title: string, details: string): string {
  return `${title}\n\n<pre>${escapeHtml(details)}</pre>`;
}

export function formatPermissionEntries(
  entries: { permission: string; description: string; roles: string }[],
): string[] {
  return entries.map(({ permission, description, roles }) =>
    [`🔑 ${permission}`, `   ${description}`, `   👥 ${roles}`].map(escapeHtml).join("\n"),
  );
}

export function formatAccountDate(timestamp: string, timeZone: string): string {
  const date = new Date(timestamp);
  const localDate = new Intl.DateTimeFormat("id-ID", {
    timeZone,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
  const localTime = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(date);
  const zone = new Intl.DateTimeFormat("id-ID", {
    timeZone,
    timeZoneName: "short",
  })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName")?.value;
  return `${localDate} - ${localTime} ${zone ?? timeZone}`;
}
export function permissionTranslationKey(
  permission: string,
):
  | "permissionRead"
  | "permissionVerify"
  | "permissionReject"
  | "permissionBlock"
  | "permissionRoles" {
  switch (permission) {
    case "verification:read":
      return "permissionRead";
    case "verification:verify":
      return "permissionVerify";
    case "verification:reject":
      return "permissionReject";
    case "users:block":
      return "permissionBlock";
    default:
      return "permissionRoles";
  }
}
