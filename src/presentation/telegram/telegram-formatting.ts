export function escapeHtml(value: string): string {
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
      const padding = " ".repeat(labelWidth - displayWidth(label) + 2);
      const cleanValue = value.replace(/[\r\n\t]+/g, " ").trim();
      return `${label}${padding}${cleanValue}`;
    })
    .join("\n");
}
