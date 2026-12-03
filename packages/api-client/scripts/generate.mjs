import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(pkgRoot, "../..");
const apiDir = path.join(repoRoot, "apps", "api");
const openapiPath = path.join(pkgRoot, "openapi.json");
const generatedTsPath = path.join(pkgRoot, "src", "openapi.generated.ts");

const isCheck = process.argv.includes("--check");

function resolvePython() {
  if (process.env.PYTHON_BIN) return process.env.PYTHON_BIN;
  const winVenv = path.join(repoRoot, "venv", "Scripts", "python.exe");
  if (fs.existsSync(winVenv)) return winVenv;
  const unixVenv = path.join(repoRoot, "venv", "bin", "python");
  if (fs.existsSync(unixVenv)) return unixVenv;
  return "python";
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, sortKeys(value[k])]),
    );
  }
  return value;
}

function exportOpenApiSchema() {
  const py = resolvePython();
  const code = [
    "import json, os",
    "os.environ.setdefault('PFA_APP_ENV', 'test')",
    "from app.main import app",
    "print(json.dumps(app.openapi()))",
  ].join("; ");
  const raw = execFileSync(py, ["-c", code], {
    cwd: apiDir,
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });
  return sortKeys(JSON.parse(raw));
}

function renderGeneratedTs(schema) {
  const paths = Object.keys(schema.paths ?? {}).sort();
  const schemas = Object.keys(schema.components?.schemas ?? {}).sort();

  const pathLines = paths.map((p) => {
    const methods = Object.keys(schema.paths[p] ?? {})
      .filter((m) => ["get", "post", "put", "patch", "delete", "options", "head"].includes(m))
      .sort();
    const methodUnion = methods.map((m) => JSON.stringify(m.toUpperCase())).join(" | ") || "never";
    return `  ${JSON.stringify(p)}: ${methodUnion};`;
  });

  const schemaUnion = schemas.length > 0 ? schemas.map((s) => JSON.stringify(s)).join("\n  | ") : "never";

  return [
    "// AUTO-GENERATED from FastAPI app.openapi() via `npm --prefix packages/api-client run generate`.",
    "// Do not edit manually.",
    "",
    `export const OPENAPI_TITLE = ${JSON.stringify(schema.info?.title ?? "")} as const;`,
    `export const OPENAPI_VERSION = ${JSON.stringify(schema.info?.version ?? "")} as const;`,
    "",
    "export interface OpenApiPaths {",
    ...pathLines,
    "}",
    "",
    "export type OpenApiPath = keyof OpenApiPaths;",
    "",
    "export type OpenApiSchemaName =",
    `  | ${schemaUnion};`,
    "",
  ].join("\n");
}

const schema = exportOpenApiSchema();
const nextJson = `${JSON.stringify(schema, null, 2)}\n`;
const nextTs = renderGeneratedTs(schema);

if (isCheck) {
  const curJson = fs.existsSync(openapiPath) ? fs.readFileSync(openapiPath, "utf8").replace(/\r\n/g, "\n") : "";
  const curTs = fs.existsSync(generatedTsPath) ? fs.readFileSync(generatedTsPath, "utf8").replace(/\r\n/g, "\n") : "";
  const diffs = [];
  if (curJson !== nextJson) diffs.push("packages/api-client/openapi.json");
  if (curTs !== nextTs) diffs.push("packages/api-client/src/openapi.generated.ts");
  if (diffs.length > 0) {
    console.error(`OpenAPI client drift detected in:\n  - ${diffs.join("\n  - ")}\nRun: npm --prefix packages/api-client run generate`);
    if (curTs !== nextTs) {
      const curLines = curTs.split("\n");
      const nextLines = nextTs.split("\n");
      for (let i = 0; i < Math.max(curLines.length, nextLines.length); i++) {
        if (curLines[i] !== nextLines[i]) {
          console.error(`First TS diff at line ${i + 1}:\n  cur : ${curLines[i]}\n  next: ${nextLines[i]}`);
          break;
        }
      }
    }
    process.exit(1);
  }
  console.log(`OpenAPI client up to date (${Object.keys(schema.paths ?? {}).length} paths, ${Object.keys(schema.components?.schemas ?? {}).length} schemas).`);
} else {
  fs.writeFileSync(openapiPath, nextJson, "utf8");
  fs.writeFileSync(generatedTsPath, nextTs, "utf8");
  console.log(`Generated ${path.relative(repoRoot, openapiPath)} and ${path.relative(repoRoot, generatedTsPath)}.`);
}
