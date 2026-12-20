/**
 * Drop-in Local InsForge-Compatible Database & Storage Adapter
 * Backed by Node 24 built-in SQLite (node:sqlite) + local disk uploads.
 * ALL user data is kept inside ./data/ for easy tracking and deletion.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { initDatabase, UPLOADS_DIR, DB_PATH } = require('./init-db');
const { storeMedia, resolveUrlByAlias, serveMedia, getMediaStats } = require('./mediaEngine');

const JSON_COLUMNS = new Set(['interests', 'photos', 'vibes', 'badges']);
const BOOL_COLUMNS = new Set(['is_read', 'is_active']);
const SAFE_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

let _db = null;
function getDb() {
    if (!_db) {
        _db = initDatabase();
    }
    return _db;
}

function assertIdent(name) {
    if (!SAFE_IDENT.test(name)) {
        throw new Error(`Invalid SQL identifier: ${name}`);
    }
    return name;
}

function serializeValue(col, val) {
    if (val === undefined) return null;
    if (val === null) return null;
    if (JSON_COLUMNS.has(col)) {
        return typeof val === 'string' ? val : JSON.stringify(val);
    }
    if (BOOL_COLUMNS.has(col) || typeof val === 'boolean') {
        return val ? 1 : 0;
    }
    if (val instanceof Date) return val.toISOString();
    if (Array.isArray(val) || (typeof val === 'object' && val !== null)) {
        return JSON.stringify(val);
    }
    return val;
}

function deserializeRow(row) {
    if (!row) return row;
    const out = {};
    for (const [k, v] of Object.entries(row)) {
        if (JSON_COLUMNS.has(k) && typeof v === 'string') {
            try {
                out[k] = JSON.parse(v);
            } catch {
                out[k] = [];
            }
        } else if (BOOL_COLUMNS.has(k)) {
            out[k] = Boolean(v);
        } else {
            out[k] = v;
        }
    }
    return out;
}

function parseSelectSpec(selectStr) {
    const raw = (selectStr || '*').trim();
    const relations = [];
    const baseCols = [];

    // Split top-level commas (respecting parentheses)
    const parts = [];
    let depth = 0;
    let current = '';
    for (const ch of raw) {
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        if (ch === ',' && depth === 0) {
            if (current.trim()) parts.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    if (current.trim()) parts.push(current.trim());

    for (const part of parts) {
        // Matches: alias:table!fk(col1, col2) OR table(col1, col2)
        const relMatch = part.match(/^(?:([a-zA-Z_]\w*):)?([a-zA-Z_]\w*)(?:!([a-zA-Z_]\w*))?\((.*)\)$/);
        if (relMatch) {
            const [, alias, relTable, fkCol, colsStr] = relMatch;
            relations.push({
                alias: alias || relTable,
                relTable: assertIdent(relTable),
                fkCol: fkCol ? assertIdent(fkCol) : null,
                cols: colsStr.split(',').map((c) => c.trim()).filter(Boolean),
            });
        } else {
            baseCols.push(part);
        }
    }

    return {
        selectAll: baseCols.length === 0 || baseCols.includes('*'),
        baseCols: baseCols.filter((c) => c !== '*').map(assertIdent),
        relations,
    };
}

function parseOrExpression(orStr) {
    // Supports patterns like: user1_id.eq.abc,user2_id.eq.def
    const clauses = [];
    const params = [];
    for (const item of orStr.split(',').map((s) => s.trim()).filter(Boolean)) {
        const m = item.match(/^([a-zA-Z_]\w*)\.(eq|neq|gt|gte|lt|lte)\.(.*)$/);
        if (m) {
            const [, col, op, val] = m;
            assertIdent(col);
            const sqlOp = { eq: '=', neq: '!=', gt: '>', gte: '>=', lt: '<', lte: '<=' }[op];
            clauses.push(`"${col}" ${sqlOp} ?`);
            params.push(val);
        }
    }
    return { sql: clauses.length ? `(${clauses.join(' OR ')})` : '1=1', params };
}

class LocalQueryBuilder {
    constructor(table) {
        this.table = assertIdent(table);
        this.operation = 'select';
        this.selectStr = '*';
        this.selectOptions = {};
        this.payload = null;
        this.wheres = [];
        this.params = [];
        this.orderBy = null;
        this.limitVal = null;
        this.offsetVal = null;
        this.expectSingle = false;
    }

    select(cols = '*', options = {}) {
        this.selectStr = cols;
        this.selectOptions = options || {};
        return this;
    }

    insert(rows) {
        this.operation = 'insert';
        this.payload = Array.isArray(rows) ? rows : [rows];
        return this;
    }

    update(values) {
        this.operation = 'update';
        this.payload = values;
        return this;
    }

    delete() {
        this.operation = 'delete';
        return this;
    }

    eq(col, val) {
        assertIdent(col);
        this.wheres.push(`"${col}" = ?`);
        this.params.push(serializeValue(col, val));
        return this;
    }

    neq(col, val) {
        assertIdent(col);
        this.wheres.push(`"${col}" != ?`);
        this.params.push(serializeValue(col, val));
        return this;
    }

    gt(col, val) {
        assertIdent(col);
        this.wheres.push(`"${col}" > ?`);
        this.params.push(serializeValue(col, val));
        return this;
    }

    gte(col, val) {
        assertIdent(col);
        this.wheres.push(`"${col}" >= ?`);
        this.params.push(serializeValue(col, val));
        return this;
    }

    lt(col, val) {
        assertIdent(col);
        this.wheres.push(`"${col}" < ?`);
        this.params.push(serializeValue(col, val));
        return this;
    }

    lte(col, val) {
        assertIdent(col);
        this.wheres.push(`"${col}" <= ?`);
        this.params.push(serializeValue(col, val));
        return this;
    }

    in(col, values) {
        assertIdent(col);
        const list = Array.isArray(values) ? values : [];
        if (list.length === 0) {
            this.wheres.push('1=0');
            return this;
        }
        const placeholders = list.map(() => '?').join(', ');
        this.wheres.push(`"${col}" IN (${placeholders})`);
        for (const v of list) this.params.push(serializeValue(col, v));
        return this;
    }

    not(col, op, val) {
        assertIdent(col);
        if (op === 'in') {
            const inner = String(val).replace(/^\(/, '').replace(/\)$/, '').trim();
            const list = inner ? inner.split(',').map((s) => s.trim()).filter(Boolean) : [];
            if (list.length > 0) {
                const placeholders = list.map(() => '?').join(', ');
                this.wheres.push(`"${col}" NOT IN (${placeholders})`);
                for (const v of list) this.params.push(v);
            }
        } else if (op === 'eq') {
            this.wheres.push(`"${col}" != ?`);
            this.params.push(serializeValue(col, val));
        } else if (op === 'is' && String(val).toLowerCase() === 'null') {
            this.wheres.push(`"${col}" IS NOT NULL`);
        }
        return this;
    }

    or(expr) {
        const { sql, params } = parseOrExpression(expr);
        this.wheres.push(sql);
        this.params.push(...params);
        return this;
    }

    order(col, opts = {}) {
        assertIdent(col);
        const dir = opts && opts.ascending === false ? 'DESC' : 'ASC';
        this.orderBy = `"${col}" ${dir}`;
        return this;
    }

    limit(n) {
        this.limitVal = Math.max(0, Number(n) || 0);
        return this;
    }

    range(from, to) {
        const start = Math.max(0, Number(from) || 0);
        const end = Math.max(start, Number(to) || start);
        this.offsetVal = start;
        this.limitVal = end - start + 1;
        return this;
    }

    single() {
        this.expectSingle = true;
        this.limitVal = 1;
        return this;
    }

    _attachRelations(db, rows, relations) {
        if (!relations.length || !rows.length) return rows;
        return rows.map((row) => {
            const enriched = { ...row };
            for (const rel of relations) {
                const fk = rel.fkCol || (rel.relTable === 'users' ? 'user_id' : `${rel.relTable.slice(0, -1)}_id`);
                const fkVal = row[fk];
                if (!fkVal) {
                    enriched[rel.alias] = null;
                    continue;
                }
                const colSql = rel.cols.length && !rel.cols.includes('*')
                    ? rel.cols.map((c) => `"${assertIdent(c)}"`).join(', ')
                    : '*';
                const relRow = db.prepare(`SELECT ${colSql} FROM "${rel.relTable}" WHERE "id" = ? LIMIT 1`).get(fkVal);
                enriched[rel.alias] = relRow ? deserializeRow(relRow) : null;
            }
            return enriched;
        });
    }

    _tableColumns(db) {
        return new Set(db.prepare(`PRAGMA table_info("${this.table}")`).all().map((c) => c.name));
    }

    execute() {
        try {
            const db = getDb();
            const whereSql = this.wheres.length ? `WHERE ${this.wheres.join(' AND ')}` : '';
            const now = new Date().toISOString();

            if (this.operation === 'select') {
                const spec = parseSelectSpec(this.selectStr);
                const colSql = spec.selectAll
                    ? '*'
                    : spec.baseCols.map((c) => `"${c}"`).join(', ');

                let count = null;
                if (this.selectOptions && this.selectOptions.count === 'exact') {
                    const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM "${this.table}" ${whereSql}`).get(...this.params);
                    count = countRow ? countRow.cnt : 0;
                }

                let sql = `SELECT ${colSql} FROM "${this.table}" ${whereSql}`;
                if (this.orderBy) sql += ` ORDER BY ${this.orderBy}`;
                if (this.limitVal !== null) sql += ` LIMIT ${this.limitVal}`;
                if (this.offsetVal !== null) sql += ` OFFSET ${this.offsetVal}`;

                let rows = db.prepare(sql).all(...this.params).map(deserializeRow);
                rows = this._attachRelations(db, rows, spec.relations);

                if (this.expectSingle) {
                    if (!rows.length) {
                        return { data: null, error: null, count: count ?? 0 };
                    }
                    return { data: rows[0], error: null, count: count ?? 1 };
                }
                return { data: rows, error: null, count: count ?? rows.length };
            }

            if (this.operation === 'insert') {
                const validCols = this._tableColumns(db);
                const inserted = [];
                for (const rawRow of this.payload) {
                    const row = { ...rawRow };
                    if (validCols.has('id') && !row.id) row.id = crypto.randomUUID();
                    if (validCols.has('created_at') && !row.created_at) row.created_at = now;
                    if (validCols.has('updated_at') && !row.updated_at) row.updated_at = now;
                    if (validCols.has('last_active') && !row.last_active) row.last_active = now;

                    const keys = Object.keys(row).filter((k) => validCols.has(k));
                    const colsSql = keys.map((k) => `"${assertIdent(k)}"`).join(', ');
                    const placeholders = keys.map(() => '?').join(', ');
                    const values = keys.map((k) => serializeValue(k, row[k]));
                    db.prepare(`INSERT INTO "${this.table}" (${colsSql}) VALUES (${placeholders})`).run(...values);

                    if (validCols.has('id') && row.id) {
                        const saved = db.prepare(`SELECT * FROM "${this.table}" WHERE "id" = ? LIMIT 1`).get(row.id);
                        inserted.push(saved ? deserializeRow(saved) : deserializeRow(row));
                    } else {
                        inserted.push(deserializeRow(row));
                    }
                }
                return { data: this.expectSingle ? inserted[0] || null : inserted, error: null, count: inserted.length };
            }

            if (this.operation === 'update') {
                const validCols = this._tableColumns(db);
                const updates = { ...this.payload };
                if (validCols.has('updated_at') && !updates.updated_at) updates.updated_at = now;
                const keys = Object.keys(updates).filter((k) => validCols.has(k));
                if (keys.length === 0) return { data: this.expectSingle ? null : [], error: null, count: 0 };

                const existing = db.prepare(`SELECT * FROM "${this.table}" ${whereSql}`).all(...this.params).map(deserializeRow);
                const setSql = keys.map((k) => `"${assertIdent(k)}" = ?`).join(', ');
                const setVals = keys.map((k) => serializeValue(k, updates[k]));
                db.prepare(`UPDATE "${this.table}" SET ${setSql} ${whereSql}`).run(...setVals, ...this.params);

                let updated = existing;
                if (validCols.has('id') && existing.length) {
                    const ids = existing.map((r) => r.id).filter(Boolean);
                    if (ids.length) {
                        const ph = ids.map(() => '?').join(', ');
                        updated = db.prepare(`SELECT * FROM "${this.table}" WHERE "id" IN (${ph})`).all(...ids).map(deserializeRow);
                    }
                }
                return { data: this.expectSingle ? updated[0] || null : updated, error: null, count: updated.length };
            }

            if (this.operation === 'delete') {
                const existing = db.prepare(`SELECT * FROM "${this.table}" ${whereSql}`).all(...this.params).map(deserializeRow);
                db.prepare(`DELETE FROM "${this.table}" ${whereSql}`).run(...this.params);
                return { data: this.expectSingle ? existing[0] || null : existing, error: null, count: existing.length };
            }

            return { data: null, error: new Error(`Unsupported operation: ${this.operation}`), count: 0 };
        } catch (error) {
            return { data: null, error: { message: error.message, code: error.code || 'LOCAL_DB_ERROR' }, count: 0 };
        }
    }

    then(resolve, reject) {
        return Promise.resolve(this.execute()).then(resolve, reject);
    }
}

function createLocalStorageBucket(bucketName) {
    return {
        async upload(fileName, fileData) {
            try {
                const stored = await storeMedia(fileData, { bucket: bucketName, alias: fileName });
                return {
                    data: {
                        path: `${bucketName}/${path.basename(fileName)}`,
                        hash: stored.hash,
                        deduplicated: stored.deduplicated,
                        url: stored.url,
                        variants: stored.variants,
                    },
                    error: null,
                };
            } catch (error) {
                return { data: null, error: { message: error.message } };
            }
        },
        getPublicUrl(fileName) {
            return resolveUrlByAlias(fileName, 'full');
        },
    };
}

const localInsforge = {
    isLocal: true,
    dbPath: DB_PATH,
    serveMedia,
    getMediaStats,
    database: {
        from(table) {
            return new LocalQueryBuilder(table);
        },
    },
    storage: {
        from(bucketName) {
            return createLocalStorageBucket(bucketName);
        },
    },
};

module.exports = { localInsforge, getDb, DB_PATH, UPLOADS_DIR };
