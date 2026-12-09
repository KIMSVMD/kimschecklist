// Copies the app's tables from a Neon backup (made by the export step) into Vibe Base, keeping ids.
// Runs in ONE transaction with the owner key: empties the app tables, inserts parents before
// children (foreign keys), then moves every id sequence past the copied rows. Prints no secrets.
//   node script/vb-import-neon.cjs <path to neon-backup-YYYY-MM-DD.json>
// Safe to re-run (e.g. a final copy on cutover day): it replaces the tables' contents each time.
const fs = require("fs");
const pg = require("pg");
const { vibeBaseUrl } = require("./vb-url.cjs");

const SKIP = new Set(["playing_with_neon", "user_sessions"]); // Neon sample table, unused old sessions

(async () => {
  const file = process.argv[2];
  if (!file) throw new Error("usage: node script/vb-import-neon.cjs <neon-backup.json>");
  const backup = JSON.parse(fs.readFileSync(file, "utf8"));
  const tables = Object.keys(backup.tables).filter(t => !SKIP.has(t));

  const c = new pg.Client({ connectionString: vibeBaseUrl("owner"), query_timeout: 120000 });
  await c.connect();
  try {
    const vbCols = {};
    for (const t of tables) {
      const r = await c.query("select column_name, data_type from information_schema.columns where table_schema='public' and table_name=$1", [t]);
      if (!r.rows.length) throw new Error(`table ${t} missing in Vibe Base`);
      vbCols[t] = Object.fromEntries(r.rows.map(x => [x.column_name, x.data_type]));
    }

    // Parents first: order tables so every foreign-key target is filled before the table pointing at it.
    const fks = (await c.query(`
      select tc.table_name as child, ccu.table_name as parent
      from information_schema.table_constraints tc
      join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name
      where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public'`)).rows;
    const order = [];
    const visit = (t, seen = new Set()) => {
      if (order.includes(t) || seen.has(t)) return;
      seen.add(t);
      fks.filter(f => f.child === t && f.parent !== t && tables.includes(f.parent)).forEach(f => visit(f.parent, seen));
      order.push(t);
    };
    tables.forEach(t => visit(t));

    await c.query("begin");
    await c.query(`truncate ${order.map(t => `public."${t}"`).join(", ")} restart identity`);

    for (const t of order) {
      const rows = backup.tables[t].rows;
      if (!rows.length) continue;
      const cols = Object.keys(rows[0]).filter(k => vbCols[t][k]);
      const dropped = Object.keys(rows[0]).filter(k => !vbCols[t][k]);
      if (dropped.length) throw new Error(`${t}: columns not in Vibe Base: ${dropped.join(", ")}`);
      const val = (col, v) => {
        if (v == null) return null;
        const type = vbCols[t][col];
        if (type === "json" || type === "jsonb") return JSON.stringify(v);
        return v;
      };
      for (let i = 0; i < rows.length; i += 25) { // small batches: one large batch stalled on upload (2026-12-09)
        const chunk = rows.slice(i, i + 25);
        const params = [];
        const tuples = chunk.map(row => `(${cols.map(col => { params.push(val(col, row[col])); return `$${params.length}`; }).join(", ")})`);
        await c.query(`insert into public."${t}" (${cols.map(x => `"${x}"`).join(", ")}) values ${tuples.join(", ")}`, params);
      }
    }

    // Next new id continues after the copied ones.
    for (const t of order) {
      if (!vbCols[t].id) continue; // e.g. branch_access_codes is keyed by branch, no id sequence
      const seq = (await c.query("select pg_get_serial_sequence($1, 'id') s", [`public."${t}"`])).rows[0].s;
      if (!seq) continue;
      await c.query(`select setval($1, coalesce((select max(id) from public."${t}"), 0) + 1, false)`, [seq]);
    }

    // COMMIT on a transaction that already failed silently rolls back — make that an error.
    const done = await c.query("commit");
    if (done.command !== "COMMIT") throw new Error(`commit did not happen (${done.command})`);
    console.log("imported (in order):");
    for (const t of order) {
      const n = (await c.query(`select count(*)::int n from public."${t}"`)).rows[0].n;
      console.log(`  ${t}: ${n} / backup ${backup.tables[t].rows.length}${n === backup.tables[t].rows.length ? "" : "  <-- MISMATCH"}`);
    }
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
})().catch(e => { console.error("FAILED (nothing changed):", e.message); process.exitCode = 1; });
