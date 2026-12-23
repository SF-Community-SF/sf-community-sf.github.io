import { test } from "node:test";
import assert from "node:assert/strict";
import { limaDay } from "../lima.js";
import { createWorkspaceSync } from "../workspace-sync.js";

test("El registro y el cierre de mes usan la medianoche de Perú", () => {
  for (const [at, expected] of [
    ["2027-01-01T00:00Z", "2026-12-31"],
    ["2027-01-01T04:59:59Z", "2026-12-31"],
    ["2027-01-01T05:00Z", "2027-01-01"],
    ["2028-03-01T04:00Z", "2028-02-29"],
  ])
    assert.equal(limaDay(new Date(at)), expected);
});

const data = (n) => JSON.stringify({ projects: [{ name: n }] });
function setup() {
  const store = new Map(),
    states = [],
    writes = [];
  let db = { revision: 4, payload: data(0), accessVersion: 2, etag: "4" };
  const options = {
    uid: "one",
    initial: db,
    notify: (state) => states.push(state),
    storage: {
      getItem: (k) => store.get(k),
      setItem: (k, v) => store.set(k, v),
      removeItem: (k) => store.delete(k),
    },
    publish: async () => {},
    read: async () => db,
    write: async (record, etag) => {
      assert.equal(etag, db.etag);
      assert.equal(record.revision, db.revision + 1);
      assert.equal(record.accessVersion, 2);
      writes.push(record);
      db = { ...record, etag: String(record.revision) };
      return db;
    },
  };
  return { options, store, states, writes };
}
test("Guarda el último borrador, lo aísla por usuario y reintenta tras una recarga", async () => {
  const { options, store, writes, states } = setup();
  const sync = createWorkspaceSync({
    ...options,
    write: async () => {
      throw Error("offline");
    },
  });
  await sync.save(data(1));
  await sync.save(data(2));
  assert.equal(states.at(-1), "pending");
  assert.equal(store.size, 1);
  assert.equal(
    createWorkspaceSync({ ...options, uid: "two" }).payload,
    data(0),
  );
  const restored = createWorkspaceSync(options);
  assert.equal(restored.payload, data(2));
  await restored.retry();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].payload, data(2));
  assert.equal(store.size, 0);
  assert.equal(states.at(-1), "saved");
});
test("Recupera el acuse perdido sin duplicar ni perder la edición siguiente", async () => {
  const { options, writes, states } = setup();
  let first = true;
  const sync = createWorkspaceSync({
    ...options,
    write: async (...args) => {
      const result = await options.write(...args);
      if (first) {
        first = false;
        throw Error("offline");
      }
      return result;
    },
  });
  const run = sync.save(data(1));
  sync.save(data(2));
  await run;
  await sync.retry();
  assert.deepEqual(
    writes.map((w) => w.payload),
    [data(1), data(2)],
  );
  assert.equal(states.at(-1), "saved");
});
test("No sobreescribe otra revisión al restaurar", async () => {
  const { options, store, writes, states } = setup();
  await createWorkspaceSync({
    ...options,
    write: async () => {
      throw Error("offline");
    },
  }).save(data(1));
  const sync = createWorkspaceSync({
    ...options,
    initial: { revision: 5, payload: data(3) },
  });
  await sync.retry();
  assert.equal(sync.payload, data(1));
  assert.equal(states.at(-1), "conflict");
  assert.equal(writes.length, 0);
  assert.equal(store.size, 1);
});
test("Si falla la publicación compartida, reintenta solo el resumen", async () => {
  const { options, writes, states } = setup();
  let n = 0;
  const sync = createWorkspaceSync({
    ...options,
    publish: async () => {
      if (!n++) throw Error("offline");
    },
  });
  await sync.save(data(1));
  assert.equal(states.at(-1), "shared");
  await sync.retry();
  assert.equal(writes.length, 1);
  assert.equal(states.at(-1), "saved");
});
