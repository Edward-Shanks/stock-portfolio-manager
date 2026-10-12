/**
 * Start Next.js using PORT / FRONTEND_PORT from project root .env only.
 * Usage: node scripts/run-frontend.mjs [dev|start]
 */
import { spawn } from "child_process";
import { readFileSync } from "fs";
import { resolve } from "path";

function loadEnvFile(filePath) {
  const env = { ...process.env };
  let text = "";
  try {
    text = readFileSync(filePath, "utf8");
  } catch {
    return env;
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (env[key] === undefined) env[key] = val;
  }
  return env;
}

const mode = process.argv[2] === "start" ? "start" : "dev";
const env = loadEnvFile(resolve(process.cwd(), ".env"));
const port = String(env.PORT || env.FRONTEND_PORT || "3005").trim() || "3005";
env.PORT = port;

const child = spawn(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["next", mode, "-p", port],
  { stdio: "inherit", env, shell: true }
);

child.on("exit", (code) => process.exit(code ?? 0));
