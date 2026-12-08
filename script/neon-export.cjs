// Exports every table of the old Neon database to one JSON backup (single consistent snapshot,
// read-only), for script/vb-import-neon.cjs. The Neon connection string is read from
// ../noa-secrets/neon-url.txt (outside the project) or NEON_URL_FILE. Prints no secrets.
//   node script/neon-export.cjs            -> ../noa-secrets/neon-backup-YYYY-MM-DD.json
const fs = require("fs");
const path = require("path");
const pg = require("pg");
pg.types.setTypeParser(1114, v => v); // timestamps kept exactly as stored
pg.types.setTypeParser(1184, v => v);

const SECRETS = path.resolve(__dirname, "..", "..", "noa-secrets");
const urlFile = process.env.NEON_URL_FILE || path.join(SECRETS, "neon-url.txt");

(async () => {
  const url = fs.readFileSync(urlFile, "utf8").trim().replace(/&?channel_binding=require/, "");
  const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false }, query_timeout: 120000 });
  await c.connect();
  await c.query("SET default_transaction_read_only = on");
  await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
  const t = await c.query("select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1");
  const out = { exportedAt: new Date().toISOString(), source: "neon (public)", tables: {} };
  for (const { table_name } of t.rows) {
    const cols = await c.query("select column_name, data_type, udt_name, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position", [table_name]);
    const rows = await c.query(`select * from public."${table_name}"`);
    out.tables[table_name] = { columns: cols.rows, rows: rows.rows };
  }
  await c.query("COMMIT");
  await c.end();
  const file = path.join(SECRETS, `neon-backup-${new Date().toISOString().slice(0, 10)}.json`);
  fs.writeFileSync(file, JSON.stringify(out));
  console.log("saved", file, `(${(fs.statSync(file).size / 1024 / 1024).toFixed(2)}MB)`);
  for (const [k, v] of Object.entries(out.tables)) console.log(`  ${k}: ${v.rows.length}`);
})().catch(e => { console.error("FAILED:", e.message); process.exitCode = 1; });
