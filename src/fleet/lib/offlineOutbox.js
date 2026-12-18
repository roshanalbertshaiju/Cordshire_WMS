// Offline outbox: owner-scoped, INSERT-only queue for genuinely offline new records
// (Phase 2 Slice 5, S5.1; design: ssc/docs/architecture/phase2/SLICE_5_OUTBOX_DESIGN.md).
//
// Pure module: no React, no Supabase import. Storage, the database client, the session lookup, the
// clock and the notifier are injected, so it runs under Node's test runner.
//
// Rules (approved decisions S5-D2 … S5-D8):
//   * enqueue only a genuine connectivity failure: OFFLINE, or a Supabase result
//     { error, status: 0 } whose error carries no SQLSTATE. HTTP >= 400, SQLSTATE, RLS, constraint
//     and business-rule failures are never queued. Error message text is never inspected.
//   * only INSERTs of new records on the queueable tables; UPDATE/DELETE never queue; the frozen
//     authoritative tables are refused with a visible notice (S5.2 changes their call sites).
//   * the queue belongs to { userId, organizationId }: one storage key per owner; it replays only
//     for an authenticated session of the same user in the same organization.
//   * replay is insert-only, never upsert. Any rejection (including a duplicate key) is a permanent
//     failure: the item leaves the queue, is kept in quarantine, and the user is told.
//   * items older than 72 hours are not replayed (quarantined + notice); at most 200 items per
//     owner (further offline records are refused and reported, never dropped silently).
//   * the legacy unscoped `ssc_offline_queue` is never replayed (S5-D6).

export const OUTBOX_VERSION = 2;
export const MAX_AGE_MS = 72 * 60 * 60 * 1000;
export const MAX_ITEMS = 200;

export const LEGACY_KEY = 'ssc_offline_queue';
export const QUEUE_PREFIX = 'ssc_outbox_v2:';
export const QUARANTINE_PREFIX = 'ssc_outbox_v2_quarantine:';
export const LEGACY_QUARANTINE_KEY = 'ssc_outbox_v2_legacy_quarantine';
export const LAST_ORG_PREFIX = 'ssc_outbox_v2_last_org:';

// A cause meaning "the application knows it is offline" (the existing !dbConnected fallbacks).
export const OFFLINE = Object.freeze({ kind: 'offline' });

// Authoritative financial / valuation tables (plan §5 category A): never queued, never replayed.
export const FROZEN_TABLES = Object.freeze([
  'ssc_invoices', 'ssc_eosb_provisions', 'ssc_depreciation_entries', 'ssc_equipment_cost_recovery_entries',
  'ssc_subcontract_invoices', 'ssc_subcontract_completion', 'ssc_goods_receipts', 'ssc_inventory_items',
  'ssc_material_issues', 'ssc_material_transfers', 'ssc_stock_counts', 'ssc_stock_count_items',
  // Stage 3 Stores (MW-2 stock model, ST-0/ST-1): written only by the database's stores commands, never queued
  'warehouse', 'location', 'sku', 'lot_batch', 'serial_number', 'inventory_balance', 'inventory_ledger', 'transfer_order',
  'transfer_line', 'transfer_shipment', 'transfer_receipt', 'transfer_audit', 'stock_cost', 'inventory_ledger_cost',
  'goods_receipt', 'goods_receipt_line', 'goods_receipt_line_cost',
  'material_issue', 'material_issue_line', 'material_return', 'material_return_line',
  'stock_count', 'stock_count_line', 'stock_count_cost', 'stock_adjustment', 'stock_adjustment_line', 'stock_adjustment_cost', 'stock_adjustment_line_cost',
]);

// Tables whose new records may queue while offline (plan §5 categories B and C; S5-D8).
export const QUEUEABLE_TABLES = Object.freeze([
  'ssc_purchase_orders', 'ssc_po_documents', 'ssc_subcontract_pos', 'ssc_subcontract_variations', 'ssc_subcontract_progress',
  'ssc_subcontract_measurements', 'ssc_subcontract_boq_items', 'ssc_subcontract_materials',
  'ssc_project_variations', 'ssc_project_certificates', 'ssc_material_requisitions', 'ssc_rfqs',
  'ssc_rfq_vendors', 'ssc_equipment', 'ssc_equipment_transfers', 'ssc_projects', 'ssc_rfis',
  'ssc_project_tasks', 'ssc_safety_reports', 'ssc_temporary_workers', 'ssc_clients', 'ssc_suppliers',
]);

const FROZEN = new Set(FROZEN_TABLES);
const QUEUEABLE = new Set(QUEUEABLE_TABLES);
const ID_SAFE = /^[A-Za-z0-9._:@-]{1,128}$/;

// Structural classification only (postgrest-js 2.x resolves a transport failure as
// { error: { code: '' … }, status: 0 }; an HTTP rejection has status >= 400 and a SQLSTATE code).
export function isConnectivityFailure(cause) {
  if (cause === OFFLINE) return true;
  if (!cause || typeof cause !== 'object' || cause.error == null) return false;
  if (cause.status !== 0) return false;
  const code = typeof cause.error === 'object' ? cause.error.code : undefined;
  return code === undefined || code === null || code === '';
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function validOwner(owner) {
  return isPlainObject(owner) && typeof owner.userId === 'string' && ID_SAFE.test(owner.userId)
    && typeof owner.organizationId === 'string' && ID_SAFE.test(owner.organizationId);
}

export const queueKey = (owner) => `${QUEUE_PREFIX}${owner.userId}:${owner.organizationId}`;
const quarantineKey = (userId) => `${QUARANTINE_PREFIX}${userId}`;

const tableLabel = (table) => String(table).replace(/^ssc_/, '').replace(/_/g, ' ');

export function createOfflineOutbox({
  storage,
  client,
  getSessionUserId = async () => null,
  now = () => Date.now(),
  newId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `ob-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`),
} = {}) {
  let owner = null;
  let notifier = () => {};
  let draining = null;

  const notify = (title, message) => {
    try {
      notifier(title, message);
    } catch {
      // a failing notifier must never break the queue
    }
  };

  // ---- storage (every write is a single setItem of a complete document) -------------------------

  const read = (key) => {
    if (!storage) return null;
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  };
  const write = (key, value) => {
    if (!storage) return false;
    try {
      storage.setItem(key, value);
      return true;
    } catch {
      return false; // e.g. quota exceeded
    }
  };
  const remove = (key) => {
    try {
      storage?.removeItem(key);
    } catch {
      // ignore
    }
  };

  const appendQuarantine = (key, records) => {
    let list = [];
    try {
      const parsed = JSON.parse(read(key) ?? '[]');
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      // unreadable quarantine: start a new list (the unreadable blob is kept under a suffix)
      const raw = read(key);
      if (raw != null) write(`${key}:unreadable:${now()}`, raw);
    }
    return write(key, JSON.stringify([...list, ...records]));
  };

  // Reads an owner's queue. Corrupt or foreign-format content is moved aside (never replayed, never
  // crashes the app) and the queue starts empty.
  const readQueue = (o) => {
    const key = queueKey(o);
    const raw = read(key);
    if (raw == null) return [];
    try {
      const doc = JSON.parse(raw);
      if (isPlainObject(doc) && doc.version === OUTBOX_VERSION && Array.isArray(doc.items)) return doc.items;
    } catch {
      // fall through
    }
    appendQuarantine(quarantineKey(o.userId), [{ reason: 'corrupt_queue', at: new Date(now()).toISOString(), raw }]);
    remove(key);
    notify('Offline changes', 'Stored offline changes were unreadable and were set aside. Please re-enter them if still needed.');
    return [];
  };
  const writeQueue = (o, items) =>
    items.length === 0 ? (remove(queueKey(o)), true) : write(queueKey(o), JSON.stringify({ version: OUTBOX_VERSION, items }));

  // ---- owner -------------------------------------------------------------------------------------

  const setOwner = (next) => {
    owner = validOwner(next) ? { userId: next.userId, organizationId: next.organizationId } : null;
    if (owner) write(`${LAST_ORG_PREFIX}${owner.userId}`, owner.organizationId);
    return owner;
  };
  const lastKnownOrganization = (userId) => {
    if (typeof userId !== 'string' || !ID_SAFE.test(userId)) return null;
    const v = read(`${LAST_ORG_PREFIX}${userId}`);
    return typeof v === 'string' && ID_SAFE.test(v) ? v : null;
  };

  // ---- enqueue -----------------------------------------------------------------------------------

  // Returns { queued: true } or { queued: false, reason }. Callers must treat queued:false as a
  // visible failure (and undo any optimistic local change).
  const enqueue = (mutation, cause) => {
    const table = mutation?.table;
    const action = mutation?.action;
    if (FROZEN.has(table)) {
      notify('Not saved', `The ${tableLabel(table)} change requires a connection and was not saved. Please redo it when online.`);
      return { queued: false, reason: 'frozen_table' };
    }
    if (action !== 'INSERT') return { queued: false, reason: 'action_not_queueable' };
    if (!QUEUEABLE.has(table)) return { queued: false, reason: 'table_not_queueable' };
    if (!isConnectivityFailure(cause)) return { queued: false, reason: 'not_a_connectivity_failure' };
    if (!owner) {
      notify('Not saved', 'You are offline and your session could not be verified, so this change was not saved.');
      return { queued: false, reason: 'no_owner' };
    }
    if (!isPlainObject(mutation.payload)) return { queued: false, reason: 'invalid_payload' };
    const items = readQueue(owner);
    if (items.length >= MAX_ITEMS) {
      notify('Not saved', `The offline queue is full (${MAX_ITEMS} changes). Reconnect to sync before adding more.`);
      return { queued: false, reason: 'queue_full' };
    }
    const item = {
      version: OUTBOX_VERSION,
      id: newId(),
      createdAt: new Date(now()).toISOString(),
      owner: { ...owner },
      table,
      action: 'INSERT',
      payload: mutation.payload,
      attempts: 0,
    };
    if (!writeQueue(owner, [...items, item])) {
      notify('Not saved', 'The change could not be stored for offline sync (browser storage unavailable or full).');
      return { queued: false, reason: 'storage_unavailable' };
    }
    return { queued: true };
  };

  // All-or-nothing enqueue of several new records created by ONE user action (e.g. inviting several
  // RFQ vendors): either every record is queued in a single write, or none is.
  const enqueueBatch = (mutations, cause) => {
    if (!Array.isArray(mutations) || mutations.length === 0) return { queued: false, reason: 'invalid_payload' };
    const frozen = mutations.find((m) => FROZEN.has(m?.table));
    if (frozen) {
      notify('Not saved', `The ${tableLabel(frozen.table)} change requires a connection and was not saved. Please redo it when online.`);
      return { queued: false, reason: 'frozen_table' };
    }
    if (mutations.some((m) => m?.action !== 'INSERT')) return { queued: false, reason: 'action_not_queueable' };
    if (mutations.some((m) => !QUEUEABLE.has(m?.table))) return { queued: false, reason: 'table_not_queueable' };
    if (!isConnectivityFailure(cause)) return { queued: false, reason: 'not_a_connectivity_failure' };
    if (!owner) {
      notify('Not saved', 'You are offline and your session could not be verified, so this change was not saved.');
      return { queued: false, reason: 'no_owner' };
    }
    if (mutations.some((m) => !isPlainObject(m.payload))) return { queued: false, reason: 'invalid_payload' };
    const items = readQueue(owner);
    if (items.length + mutations.length > MAX_ITEMS) {
      notify('Not saved', `The offline queue is full (${MAX_ITEMS} changes). Reconnect to sync before adding more.`);
      return { queued: false, reason: 'queue_full' };
    }
    const createdAt = new Date(now()).toISOString();
    const added = mutations.map((m) => ({
      version: OUTBOX_VERSION, id: newId(), createdAt, owner: { ...owner }, table: m.table, action: 'INSERT', payload: m.payload, attempts: 0,
    }));
    if (!writeQueue(owner, [...items, ...added])) {
      notify('Not saved', 'The change could not be stored for offline sync (browser storage unavailable or full).');
      return { queued: false, reason: 'storage_unavailable' };
    }
    return { queued: true };
  };

  // ---- drain -------------------------------------------------------------------------------------

  const validItem = (item, o) =>
    isPlainObject(item) && item.version === OUTBOX_VERSION && typeof item.id === 'string'
    && isPlainObject(item.owner) && item.owner.userId === o.userId && item.owner.organizationId === o.organizationId
    && item.action === 'INSERT' && QUEUEABLE.has(item.table) && !FROZEN.has(item.table)
    && isPlainObject(item.payload) && typeof item.createdAt === 'string' && !Number.isNaN(Date.parse(item.createdAt));

  const drainOnce = async () => {
    const o = owner;
    const result = { synced: 0, rejected: 0, expired: 0, invalid: 0, skipped: null };
    if (!o) return { ...result, skipped: 'no_owner' };
    let sessionUserId;
    try {
      sessionUserId = await getSessionUserId();
    } catch {
      sessionUserId = null;
    }
    if (!sessionUserId || sessionUserId !== o.userId) return { ...result, skipped: 'session_mismatch' };

    // Entries that are not objects with a string id cannot be tracked individually: set them all
    // aside in one write before replaying anything.
    const all = readQueue(o);
    const junk = all.filter((i) => !isPlainObject(i) || typeof i.id !== 'string');
    if (junk.length) {
      result.invalid += junk.length;
      appendQuarantine(quarantineKey(o.userId), junk.map((item) => ({ reason: 'invalid_item', at: new Date(now()).toISOString(), item })));
      writeQueue(o, readQueue(o).filter((i) => isPlainObject(i) && typeof i.id === 'string'));
    }

    const done = new Set();
    // Re-read before every item so records enqueued during the drain are never overwritten.
    for (;;) {
      if (owner !== o) break; // owner changed mid-drain: stop
      const items = readQueue(o).filter((i) => isPlainObject(i) && typeof i.id === 'string');
      const item = items.find((i) => !done.has(i.id));
      if (!item) break;
      done.add(item.id);
      const settle = (reason, extra = {}) => {
        appendQuarantine(quarantineKey(o.userId), [{ reason, at: new Date(now()).toISOString(), item, ...extra }]);
        writeQueue(o, readQueue(o).filter((i) => i?.id !== item.id));
      };

      if (!validItem(item, o)) {
        result.invalid++;
        settle('invalid_item');
        continue;
      }
      if (now() - Date.parse(item.createdAt) > MAX_AGE_MS) {
        result.expired++;
        settle('expired');
        continue;
      }
      let res;
      try {
        res = await client.from(item.table).insert([item.payload]);
      } catch {
        // unexpected client exception: bounded retries, then set aside
        const attempts = (item.attempts || 0) + 1;
        if (attempts >= 3) {
          result.rejected++;
          settle('client_exception');
        } else {
          writeQueue(o, readQueue(o).map((i) => (i?.id === item.id ? { ...i, attempts } : i)));
        }
        break;
      }
      if (!res?.error) {
        result.synced++;
        writeQueue(o, readQueue(o).filter((i) => i?.id !== item.id));
        continue;
      }
      if (isConnectivityFailure(res)) break; // still offline: keep the item, retry later
      // Permanent: the server rejected it (RLS, constraint, duplicate key, business rule). Never
      // retried, never overwritten; kept in quarantine and reported.
      result.rejected++;
      settle('rejected', { sqlstate: typeof res.error?.code === 'string' ? res.error.code : null });
    }
    return result;
  };

  // Single-flight: concurrent triggers share one drain.
  const drain = async (notifyCallback) => {
    if (typeof notifyCallback === 'function') notifier = notifyCallback;
    if (!draining) {
      draining = drainOnce().finally(() => {
        draining = null;
      });
    }
    const r = await draining;
    if (r.synced > 0) notify('Cloud Sync', `${r.synced} offline change(s) synchronized.`);
    if (r.rejected > 0) notify('Cloud Sync', `${r.rejected} offline change(s) were rejected by the server and were not saved. Please review and redo them.`);
    if (r.expired > 0) notify('Cloud Sync', `${r.expired} offline change(s) were older than 72 hours and were not sent. Please redo them if still needed.`);
    if (r.invalid > 0) notify('Cloud Sync', `${r.invalid} stored offline change(s) were unreadable and were not sent.`);
    return r;
  };

  // ---- lifecycle ---------------------------------------------------------------------------------

  const pendingCount = () => (owner ? readQueue(owner).length : 0);
  // Explicit logout (S5-D2): discard the current owner's queue after the user confirmed.
  const discardOwnerQueue = () => {
    if (owner) remove(queueKey(owner));
  };

  // S5-D6: the legacy unscoped queue is never replayed. Frozen-table items are discarded, the rest
  // set aside; the key is removed. Returns counts for the one-time notice.
  const migrateLegacy = () => {
    const raw = read(LEGACY_KEY);
    if (raw == null) return { found: false, discarded: 0, quarantined: 0 };
    let items = [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      items = null;
    }
    let discarded = 0;
    let quarantined;
    const at = new Date(now()).toISOString();
    if (items === null) {
      appendQuarantine(LEGACY_QUARANTINE_KEY, [{ reason: 'legacy_unreadable', at, raw }]);
      quarantined = 1;
    } else {
      const keep = [];
      for (const item of items) {
        if (isPlainObject(item) && FROZEN.has(item.table)) discarded++;
        else keep.push({ reason: 'legacy_unverified_owner', at, item });
      }
      if (keep.length) appendQuarantine(LEGACY_QUARANTINE_KEY, keep);
      quarantined = keep.length;
    }
    remove(LEGACY_KEY);
    return { found: true, discarded, quarantined };
  };

  return {
    setOwner,
    getOwner: () => (owner ? { ...owner } : null),
    lastKnownOrganization,
    setNotifier: (fn) => {
      notifier = typeof fn === 'function' ? fn : () => {};
    },
    enqueue,
    enqueueBatch,
    drain,
    pendingCount,
    discardOwnerQueue,
    migrateLegacy,
  };
}
