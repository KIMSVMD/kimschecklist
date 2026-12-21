// Applies one SQL file to Vibe Base with the owner key, in one transaction (NoA rule: table
// changes are a one-time step, never done by the running app). Prints no secrets.
//   node script/vb-apply-sql.cjs script/sql/<file>.sql
const fs = require("fs");
const pg = require("pg");
const { vibeBaseUrl } = require("./vb-url.cjs");

(async () => {
  const file = process.argv[2];
  if (!file) throw new Error("usage: node script/vb-apply-sql.cjs <file.sql>");
  const sql = fs.readFileSync(file, "utf8");
  const c = new pg.Client({ connectionString: vibeBaseUrl("owner"), query_timeout: 60000 });
  await c.connect();
  try {
    await c.query("begin");
    await c.query(sql);
    const done = await c.query("commit");
    if (done.command !== "COMMIT") throw new Error(`commit did not happen (${done.command})`);
    console.log("applied", file);
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
})().catch(e => { console.error("FAILED (nothing changed):", e.message); process.exitCode = 1; });
