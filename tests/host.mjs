// A small stand-in for Leafen around the built worker: the Extism calls, the
// app's SQLite file and people's names, as docs/leafen-guide.md describes them.
// It is for trying the worker here; it is no Leafen, and never in the package.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { WASI } from "node:wasi";

const here = (name) => new URL(`../${name}`, import.meta.url);
export const manifest = JSON.parse(readFileSync(here("leafen-service-app.json")));

export async function openHost({ people = { dana: "Dana", min: "Min", jo: "Jo" }, before } = {}) {
  if (!existsSync(here("workers/main.wasm"))) throw new Error("Build the worker first: AGENTS.md says how.");
  const module = await WebAssembly.compile(readFileSync(here("workers/main.wasm")));
  const data = new DatabaseSync(":memory:");
  const steps = readdirSync(here("data/")).filter((name) => /^\d+\.sql$/.test(name)).sort((a, b) => Number.parseInt(a) - Number.parseInt(b));
  for (const step of steps) { data.exec(readFileSync(here(`data/${step}`), "utf8")); if (step === "1.sql") before?.(data); }
  const notices = [];              // what the app told people
  const rooms = new Map();         // each room's connections: { person | guest, hear(text) }
  const clock = { ahead: 0 };      // seconds the worker's clock runs ahead, to try what takes days

  const one = ({ kind, sql, args, expectChanges }) => {
    if (args.some((each) => typeof each === "boolean")) throw new Error("a value that isn't one of SQLite's");
    const statement = data.prepare(sql);
    if (kind === "query") {
      statement.setReturnArrays(true);
      return { rows: statement.all(...args) };
    }
    const { changes, lastInsertRowid } = statement.run(...args);
    if (expectChanges !== undefined && changes !== expectChanges) throw Object.assign(new Error("changes"), { reason: "changes" });
    return { changes, lastInsertId: lastInsertRowid };
  };
  const sql = (asked) => {
    if (asked.kind !== "batch") return one(asked);
    data.exec("BEGIN");
    let at = 0;
    try {
      const results = asked.statements.map((each, index) => { at = index; return one(each); });
      data.exec("COMMIT");
      return { results };
    } catch (error) {
      data.exec("ROLLBACK");
      throw Object.assign(error, { statement: at });
    }
  };

  /** Runs an action: { ok, output } or { ok: false, error, message }. */
  async function run(action, input, person = "dana", more = {}) {
    if (!manifest.actions.includes(action)) return { ok: false, error: "unknown_action", message: "No such action." };
    const kept = new Map();
    let top = 8n, output = null, refusal = null;
    const keep = (bytes) => { const at = top; kept.set(at, bytes); top += BigInt(bytes.length) + 8n; return at; };
    const block = (offset) => { for (const [at, bytes] of kept) if (offset >= at && offset < at + BigInt(bytes.length || 1)) return [bytes, Number(offset - at)]; throw new Error("no such memory"); };
    const view = (offset) => { const [bytes, at] = block(offset); return [new DataView(bytes.buffer, bytes.byteOffset), at]; };
    const told = new TextEncoder().encode(JSON.stringify({
      action, input, by: "person", now: new Date(Date.now() + clock.ahead * 1000).toISOString(), language: "ko", ...more,
      ...(person ? { person: { id: person, name: people[person] } } : {}),
    }));
    const answering = (does) => (offset) => {
      let answer;
      try { answer = does(JSON.parse(new TextDecoder().decode(kept.get(offset)))); }
      catch (error) { answer = { error: error.message, reason: error.reason ?? "sql", statement: error.statement }; }
      return keep(new TextEncoder().encode(JSON.stringify(answer)));
    };
    const env = {
      input_length: () => BigInt(told.length),
      input_load_u8: (at) => told[Number(at)],
      alloc: (length) => keep(new Uint8Array(Number(length))),
      free: (at) => void kept.delete(at),
      length: (at) => BigInt(kept.get(at)?.length ?? 0),
      store_u8: (at, value) => { const [bytes, index] = block(at); bytes[index] = value; },
      load_u8: (at) => { const [bytes, index] = block(at); return bytes[index]; },
      store_u64: (at, value) => { const [bytes, index] = view(at); bytes.setBigUint64(index, BigInt.asUintN(64, value), true); },
      load_u64: (at) => { const [bytes, index] = view(at); return bytes.getBigUint64(index, true); },
      output_set: (at) => { output = kept.get(at); },
      error_set: (at) => { refusal = kept.get(at); },
    };
    const user = {
      leafen_sql: answering(sql),
      leafen_people: answering(({ people: asked }) => ({
        may: Object.fromEntries(asked.map((id) => [id, id in people])),
        names: Object.fromEntries(asked.filter((id) => id in people).map((id) => [id, people[id]])),
      })),
      leafen_notify: answering((notice) => { notices.push(notice); return {}; }),
      leafen_room_tell: answering(({ room, to, message }) => {
        const those = [...rooms.get(room) ?? []].filter((each) => to === "everyone" || to.some(({ person, guest }) => (person ? each.person === person : each.guest === guest)));
        for (const each of those) each.hear(message);
        return { reached: those.length };
      }),
    };
    const wasi = new WASI({ version: "preview1" });
    const system = wasi.getImportObject().wasi_snapshot_preview1;
    const instance = await WebAssembly.instantiate(module, {
      wasi_snapshot_preview1: { ...system, clock_time_get: (id, precision, at) => {
        const code = system.clock_time_get(id, precision, at);
        const memory = new DataView(instance.exports.memory.buffer);
        if (id === 0) memory.setBigUint64(at, memory.getBigUint64(at, true) + BigInt(clock.ahead) * 1000000000n, true);
        return code;
      } }, "extism:host/env": env,
      "extism:host/user": new Proxy(user, { get: (has, name) => has[name] ?? (() => { throw new Error(`${name} isn't here`); }), has: () => true }),
    });
    wasi.initialize(instance);
    // An action of the manifest's reads can change nothing.
    data.exec(`PRAGMA query_only = ${manifest.reads.includes(action) ? 1 : 0}`);
    const code = instance.exports[action]();
    data.exec("PRAGMA query_only = 0");
    if (code !== 0) return { ok: false, error: "app_refused", message: new TextDecoder().decode(refusal) };
    return { ok: true, output: JSON.parse(new TextDecoder().decode(output)) };
  }

  /** Comes into a room as { person } or { guest }: { say(message), leave() }, and hears what is said there. */
  function enter(room, who, hear) {
    if (!rooms.has(room)) rooms.set(room, new Set());
    const each = { ...who, hear };
    rooms.get(room).add(each);
    return {
      async say(message) {
        const answer = await run(manifest.realtime.action, null, who.person ?? null, { by: "room", room, from: who, message: typeof message === "string" ? message : JSON.stringify(message) });
        if (answer.ok) for (const other of rooms.get(room)) other.hear(JSON.stringify(answer.output));
        return answer;
      },
      leave: () => void rooms.get(room).delete(each),
    };
  }
  return { run, enter, data, people, notices, clock };
}
