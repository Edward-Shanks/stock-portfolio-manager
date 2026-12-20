/** Minimal CSV helpers for client-side column mapping before existing preview APIs. */

export function parseCsv(text: string): { headers: string[]; rows: string[][] } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (!lines.length) return { headers: [], rows: [] };
  const headers = splitCsvLine(lines[0]).map((h) => h.trim());
  const rows = lines.slice(1).map(splitCsvLine);
  return { headers, rows };
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (ch === "," && !quoted) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function quote(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}

export function buildCsv(headers: string[], rows: string[][]): string {
  return [headers.map(quote).join(","), ...rows.map((r) => r.map(quote).join(","))].join("\n");
}

export function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

export function autoMapColumns(
  headers: string[],
  fields: { key: string; label: string; aliases: string[]; required?: boolean }[]
): Record<string, string> {
  const used = new Set<string>();
  const map: Record<string, string> = {};
  for (const field of fields) {
    const hit = headers.find((h) => {
      if (used.has(h)) return false;
      const n = normalizeHeader(h);
      return field.aliases.some((a) => n === normalizeHeader(a));
    });
    if (hit) {
      map[field.key] = hit;
      used.add(hit);
    }
  }
  return map;
}

/** Rewrite a CSV so mapped source columns use the canonical header the backend expects. */
export function remapCsvFile(
  source: File,
  text: string,
  mapping: Record<string, string>,
  fields: { key: string; canonical: string }[]
): File {
  const { headers, rows } = parseCsv(text);
  const index = Object.fromEntries(headers.map((h, i) => [h, i]));
  const outHeaders = fields.map((f) => f.canonical);
  const outRows = rows.map((row) =>
    fields.map((f) => {
      const src = mapping[f.key];
      if (!src || index[src] == null) return "";
      return row[index[src]] ?? "";
    })
  );
  const csv = buildCsv(outHeaders, outRows);
  return new File([csv], source.name.replace(/\.[^.]+$/, "") + "-mapped.csv", {
    type: "text/csv",
  });
}
