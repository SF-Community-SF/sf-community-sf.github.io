// A private draft belongs to one signed-in account in this browser tab.
// Keep the in-flight snapshot too: a lost response need not mean a lost write.
export function createWorkspaceSync({
  uid,
  storage,
  initial,
  read,
  write,
  publish,
  notify,
}) {
  const key = "sf:pending:v1:" + uid;
  let remote = initial,
    draft = null,
    running = null,
    cached = false,
    conflict = false,
    verify = false;
  try {
    const raw = storage.getItem(key);
    if (raw) {
      draft = JSON.parse(raw);
      if (
        !Number.isSafeInteger(draft.base) ||
        !Array.isArray(JSON.parse(draft.payload).projects)
      )
        throw Error();
      cached = true;
    }
  } catch {
    draft = null;
  }
  const revision = () => remote?.revision || 0;
  function checkpoint() {
    try {
      if (draft) storage.setItem(key, JSON.stringify(draft));
      else storage.removeItem(key);
      cached = !!draft;
    } catch {
      cached = false;
    }
  }
  function reconcile(snapshot) {
    remote = snapshot;
    if (!draft) return;
    if (draft.payload === remote?.payload) draft = null;
    else if (draft.sent === remote?.payload && draft.base + 1 === revision()) {
      draft.base = revision();
      delete draft.sent;
    } else if (draft.base !== revision()) conflict = true;
    checkpoint();
  }
  if (draft) reconcile(initial);
  async function flush() {
    try {
      if (verify) {
        reconcile(await read());
        verify = false;
      }
      if (conflict) return;
      while (draft) {
        const payload = draft.payload;
        draft.sent = payload;
        checkpoint();
        const record = { revision: revision() + 1, payload };
        if (remote?.accessVersion === 2) record.accessVersion = 2;
        const result = await write(record, remote?.etag);
        remote = { ...record, etag: result?.etag };
        draft =
          payload === draft.payload
            ? null
            : { base: revision(), payload: draft.payload };
        checkpoint();
      }
      if (remote?.payload)
        await publish(JSON.parse(remote.payload), revision());
    } catch (error) {
      if (draft) {
        verify = true;
        if (error.message === "conflict") conflict = true;
        else if (error.message === "access-denied") {
          try {
            reconcile(await read());
          } catch {}
        }
      }
      if (!draft) throw error;
    }
  }
  function retry() {
    if (running) return running;
    if (conflict) {
      notify("conflict", cached);
      return Promise.resolve();
    }
    if (draft) notify("saving", cached);
    let failed = false;
    running = flush()
      .catch(() => {
        failed = true;
      })
      .finally(() => {
        running = null;
        if (conflict) notify("conflict", cached);
        else if (draft && !verify) return retry();
        else notify(draft ? "pending" : failed ? "shared" : "saved", cached);
      });
    return running;
  }
  return {
    get payload() {
      return draft?.payload ?? remote?.payload;
    },
    get pending() {
      return !!draft;
    },
    get idle() {
      return running || Promise.resolve();
    },
    save(payload) {
      draft = { ...draft, base: draft?.base ?? revision(), payload };
      checkpoint();
      return retry();
    },
    retry,
    discard() {
      if (conflict) {
        draft = null;
        checkpoint();
      }
    },
  };
}
