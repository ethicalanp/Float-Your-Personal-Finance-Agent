import fs from "fs";
import path from "path";

const REPO_ROOT = path.resolve(__dirname, "../../..");
const PARITY_DOC_PATH = path.join(REPO_ROOT, "docs", "testing", "mobile-parity.md");

interface ParityRow {
  feature: string;
  web: string;
  status: string;
  gap: string;
  effort: string;
  priority: string;
}

function parseParityTable(markdown: string): ParityRow[] {
  const lines = markdown.split(/\r?\n/);
  const rows: ParityRow[] = [];
  let inFeatureTable = false;

  for (const line of lines) {
    if (line.startsWith("| Feature | Web")) {
      inFeatureTable = true;
      continue;
    }
    if (inFeatureTable && line.startsWith("|---")) {
      continue;
    }
    if (inFeatureTable) {
      if (!line.trim().startsWith("|")) {
        break;
      }
      const cols = line
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim());
      if (cols.length >= 6) {
        rows.push({
          feature: cols[0],
          web: cols[1],
          status: cols[2],
          gap: cols[3],
          effort: cols[4],
          priority: cols[5],
        });
      }
    }
  }
  return rows;
}

describe("docs/testing/mobile-parity.md parity gate", () => {
  it("exists and contains a non-empty feature parity table", () => {
    expect(fs.existsSync(PARITY_DOC_PATH)).toBe(true);
    const md = fs.readFileSync(PARITY_DOC_PATH, "utf8");
    const rows = parseParityTable(md);
    expect(rows.length).toBeGreaterThanOrEqual(15);
  });

  it("ensures every row marked Done or Full cites an existing mobile route/file and an existing Jest test", () => {
    const md = fs.readFileSync(PARITY_DOC_PATH, "utf8");
    const rows = parseParityTable(md);
    const completedRows = rows.filter((r) => /^(done|full)$/i.test(r.status));
    expect(completedRows.length).toBeGreaterThan(0);

    for (const row of completedRows) {
      const mobilePaths = row.gap.match(/apps\/mobile\/(?:app|components|modules)\/[A-Za-z0-9_./()-]+/g) ?? [];
      const routePaths = row.gap.match(/apps\/mobile\/app\/[A-Za-z0-9_./()-]+\.tsx/g) ?? [];
      const testPaths = row.gap.match(/apps\/mobile\/tests\/[A-Za-z0-9_.-]+\.tsx?/g) ?? [];

      expect(mobilePaths.length).toBeGreaterThan(0);
      expect(routePaths.length).toBeGreaterThan(0);
      expect(testPaths.length).toBeGreaterThan(0);

      for (const rel of [...mobilePaths, ...testPaths]) {
        const abs = path.join(REPO_ROOT, rel);
        expect(fs.existsSync(abs)).toBe(true);
      }
    }
  });
});
