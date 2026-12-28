import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const isWindows = process.platform === "win32";
const exe = (name) => path.join(root, ".runtime", "pgsql", "bin", isWindows ? `${name}.exe` : name);
const dataDir = path.join(root, ".runtime", "pgdata");
const logFile = path.join(root, ".runtime", "pg.log");

const HOST = "127.0.0.1";
const PORT = 5434;
const DB_NAME = "aster_booking";
const DB_USER = "postgres";

const action = process.argv[2] || "status";

function loadEnv() {
  const envFile = path.join(root, ".env.local");
  if (!fs.existsSync(envFile)) return {};
  const vars = {};
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match) vars[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return vars;
}

const env = { ...loadEnv(), ...process.env };
const connectionString =
  env.DATABASE_URL || `postgres://${DB_USER}@${HOST}:${PORT}/${DB_NAME}`;

function ensureRuntime() {
  if (!fs.existsSync(exe("pg_ctl"))) {
    console.error(`PostgreSQL binaries not found in ${path.dirname(exe("pg_ctl"))}`);
    process.exit(1);
  }
}

function isRunning() {
  if (!fs.existsSync(dataDir)) return false;
  return spawnSync(exe("pg_ctl"), ["-D", dataDir, "status"], { stdio: "ignore" }).status === 0;
}

function start() {
  ensureRuntime();
  if (isRunning()) {
    console.log(`PostgreSQL already running on ${HOST}:${PORT}.`);
    return;
  }
  const result = spawnSync(
    exe("pg_ctl"),
    ["-D", dataDir, "-l", logFile, "-o", `-p ${PORT} -c listen_addresses=${HOST}`, "start", "-w"],
    { stdio: "ignore", windowsHide: true },
  );
  if (result.status !== 0) {
    console.error(`Could not start PostgreSQL. Check ${logFile}.`);
    process.exit(result.status ?? 1);
  }
  console.log(`PostgreSQL started on ${HOST}:${PORT}.`);
}

function stop() {
  if (!isRunning()) {
    console.log("PostgreSQL is not running.");
    return;
  }
  const result = spawnSync(exe("pg_ctl"), ["-D", dataDir, "stop", "-m", "fast"], {
    stdio: "inherit",
    windowsHide: true,
  });
  process.exit(result.status ?? 0);
}

function initCluster() {
  if (fs.existsSync(path.join(dataDir, "PG_VERSION"))) return;
  fs.mkdirSync(dataDir, { recursive: true });
  console.log("Initializing PostgreSQL cluster…");
  const result = spawnSync(
    exe("initdb"),
    ["-D", dataDir, "-U", DB_USER, "-A", "trust", "-E", "UTF8", "--locale=C"],
    { stdio: "ignore", windowsHide: true },
  );
  if (result.status !== 0) {
    console.error("initdb failed.");
    process.exit(result.status ?? 1);
  }
}

async function withClient(fn, database = "postgres") {
  const url = new URL(connectionString);
  url.pathname = `/${database}`;
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function ensureDatabase() {
  const exists = await withClient(async (client) => {
    const { rows } = await client.query("select 1 from pg_database where datname = $1", [DB_NAME]);
    return rows.length > 0;
  });
  if (!exists) {
    await withClient((client) => client.query(`create database ${DB_NAME}`));
    console.log(`Created database ${DB_NAME}.`);
  }
}

function sqlFiles(dir) {
  const full = path.join(root, dir);
  if (!fs.existsSync(full)) return [];
  return fs
    .readdirSync(full)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => ({ version: `${dir}/${name}`, file: path.join(full, name) }));
}

async function migrate() {
  ensureRuntime();
  if (!isRunning()) {
    console.error("PostgreSQL is not running. Run `npm run db:start` first.");
    process.exit(1);
  }
  await ensureDatabase();

  const url = new URL(connectionString);
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    await client.query("create schema if not exists local_meta");
    await client.query(`
      create table if not exists local_meta.migrations (
        version text primary key,
        applied_at timestamptz not null default now()
      )
    `);

    const applied = new Set(
      (await client.query("select version from local_meta.migrations")).rows.map((row) => row.version),
    );
    const files = [...sqlFiles("supabase/local"), ...sqlFiles("supabase/migrations")];
    let count = 0;

    for (const { version, file } of files) {
      if (applied.has(version)) continue;
      const sql = fs.readFileSync(file, "utf8");
      try {
        await client.query("begin");
        await client.query(sql);
        await client.query("insert into local_meta.migrations (version) values ($1)", [version]);
        await client.query("commit");
        console.log(`Applied ${version}`);
        count += 1;
      } catch (error) {
        await client.query("rollback").catch(() => {});
        console.error(`Migration failed: ${version}\n${error.message}`);
        process.exit(1);
      }
    }

    console.log(count === 0 ? "Database is up to date." : `Applied ${count} migration(s).`);
  } finally {
    await client.end();
  }
}

async function main() {
  switch (action) {
    case "start":
      initCluster();
      start();
      break;
    case "stop":
      stop();
      break;
    case "status": {
      const running = isRunning();
      console.log(running ? `PostgreSQL is running on ${HOST}:${PORT}.` : "PostgreSQL is not running.");
      process.exit(running ? 0 : 1);
      break;
    }
    case "migrate":
      await migrate();
      break;
    case "reset": {
      if (isRunning()) {
        spawnSync(exe("pg_ctl"), ["-D", dataDir, "stop", "-m", "fast"], {
          stdio: "ignore",
          windowsHide: true,
        });
      }
      fs.rmSync(dataDir, { recursive: true, force: true });
      fs.rmSync(path.join(root, ".data", "uploads"), { recursive: true, force: true });
      initCluster();
      start();
      await migrate();
      break;
    }
    default:
      console.error(`Unknown action "${action}". Use start, stop, status, migrate or reset.`);
      process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
