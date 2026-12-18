import { supabase as realSupabase, isSupabaseConfigured } from '../lib/supabase';

const DB_PREFIX = 'ruwa_fleet_db_';

const readTable = (table) => {
  try {
    const raw = localStorage.getItem(`${DB_PREFIX}${table}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const writeTable = (table, rows) => {
  try {
    const serialized = JSON.stringify(rows);
    localStorage.setItem(`${DB_PREFIX}${table}`, serialized);
    if (table.startsWith('ssc_')) {
      localStorage.setItem(`ssc_fallback_${table.slice(4)}`, serialized);
    }
  } catch {
    // ignore quota errors in local mode
  }
};

const matchesLike = (val, pattern, caseInsensitive = false) => {
  const s = String(val ?? '');
  const p = String(pattern ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
  const rx = new RegExp(`^${p}$`, caseInsensitive ? 'i' : '');
  return rx.test(s);
};

class LocalQueryBuilder {
  constructor(table) {
    this.table = table;
    this.op = 'select';
    this.payload = null;
    this.filters = [];
    this.orderBy = null;
    this.limitCount = null;
    this.wantSingle = false;
    this.wantMaybeSingle = false;
    this.returnRows = false;
  }

  select() {
    if (this.op === 'select') {
      this.returnRows = true;
    } else {
      this.returnRows = true;
    }
    return this;
  }

  insert(rows) {
    this.op = 'insert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  upsert(rows) {
    this.op = 'upsert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  update(patch) {
    this.op = 'update';
    this.payload = patch || {};
    return this;
  }

  delete() {
    this.op = 'delete';
    return this;
  }

  eq(col, val) {
    this.filters.push((row) => row?.[col] === val);
    return this;
  }

  neq(col, val) {
    this.filters.push((row) => row?.[col] !== val);
    return this;
  }

  in(col, vals) {
    const set = new Set(Array.isArray(vals) ? vals : []);
    this.filters.push((row) => set.has(row?.[col]));
    return this;
  }

  like(col, pattern) {
    this.filters.push((row) => matchesLike(row?.[col], pattern, false));
    return this;
  }

  ilike(col, pattern) {
    this.filters.push((row) => matchesLike(row?.[col], pattern, true));
    return this;
  }

  order(col, { ascending = true } = {}) {
    this.orderBy = { col, ascending };
    return this;
  }

  limit(n) {
    this.limitCount = n;
    return this;
  }

  single() {
    this.wantSingle = true;
    return this;
  }

  maybeSingle() {
    this.wantMaybeSingle = true;
    return this;
  }

  _applyFilters(rows) {
    if (this.filters.length === 0) return rows;
    return rows.filter((row) => this.filters.every((fn) => fn(row)));
  }

  _execute() {
    const rows = readTable(this.table);
    let resultRows = [];

    if (this.op === 'select') {
      resultRows = this._applyFilters(rows);
      if (this.orderBy) {
        const { col, ascending } = this.orderBy;
        resultRows = [...resultRows].sort((a, b) => {
          const av = a?.[col] ?? '';
          const bv = b?.[col] ?? '';
          if (av < bv) return ascending ? -1 : 1;
          if (av > bv) return ascending ? 1 : -1;
          return 0;
        });
      }
      if (typeof this.limitCount === 'number') {
        resultRows = resultRows.slice(0, this.limitCount);
      }
    } else if (this.op === 'insert') {
      const inserted = this.payload.map((item) => ({
        ...item,
        id: item.id || `loc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      }));
      const next = [...inserted, ...rows];
      writeTable(this.table, next);
      resultRows = inserted;
    } else if (this.op === 'upsert') {
      const next = [...rows];
      const upserted = [];
      for (const item of this.payload) {
        const idx = item.id ? next.findIndex((r) => r.id === item.id) : -1;
        if (idx >= 0) {
          next[idx] = { ...next[idx], ...item };
          upserted.push(next[idx]);
        } else {
          const created = {
            ...item,
            id: item.id || `loc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          };
          next.unshift(created);
          upserted.push(created);
        }
      }
      writeTable(this.table, next);
      resultRows = upserted;
    } else if (this.op === 'update') {
      const updated = [];
      const next = rows.map((row) => {
        if (this.filters.every((fn) => fn(row))) {
          const merged = { ...row, ...this.payload };
          updated.push(merged);
          return merged;
        }
        return row;
      });
      writeTable(this.table, next);
      resultRows = updated;
    } else if (this.op === 'delete') {
      const deleted = [];
      const next = rows.filter((row) => {
        const match = this.filters.every((fn) => fn(row));
        if (match) deleted.push(row);
        return !match;
      });
      writeTable(this.table, next);
      resultRows = deleted;
    }

    if (this.wantSingle) {
      if (resultRows.length === 0) {
        return { data: null, error: { code: 'PGRST116', message: 'Row not found' }, status: 406 };
      }
      return { data: resultRows[0], error: null, status: 200 };
    }
    if (this.wantMaybeSingle) {
      return { data: resultRows[0] ?? null, error: null, status: 200 };
    }
    return { data: resultRows, error: null, status: 200 };
  }

  then(resolve, reject) {
    try {
      return Promise.resolve(this._execute()).then(resolve, reject);
    } catch (err) {
      return Promise.reject(err).then(resolve, reject);
    }
  }
}

const readFileAsDataUrl = (file) =>
  new Promise((resolve) => {
    if (typeof FileReader === 'undefined' || !file) {
      resolve('');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });

const createLocalSupabaseShim = () => {
  const storageUrls = new Map();
  return {
    from: (table) => new LocalQueryBuilder(table),
    storage: {
      from: (bucket) => ({
        upload: async (path, file) => {
          const dataUrl = await readFileAsDataUrl(file);
          storageUrls.set(`${bucket}/${path}`, dataUrl);
          return { data: { path }, error: null };
        },
        getPublicUrl: (path) => ({
          data: { publicUrl: storageUrls.get(`${bucket}/${path}`) || '' },
        }),
      }),
    },
  };
};

export { isSupabaseConfigured };
export const supabase = isSupabaseConfigured && realSupabase ? realSupabase : createLocalSupabaseShim();
