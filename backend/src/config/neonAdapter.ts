/**
 * Neon Postgres drop-in adapter matching the subset of @insforge/sdk used by Tremble controllers.
 * Uses a pooled pg.Pool optimized for Vercel Serverless Functions.
 */
import crypto from 'crypto';
import { Pool } from 'pg';

const SAFE_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const JSON_COLUMNS = new Set(['badges', 'answers_json']);

let _pool: Pool | null = null;

function getPool(): Pool {
    if (!_pool) {
        const connectionString = process.env.DATABASE_URL;
        if (!connectionString) {
            throw new Error('DATABASE_URL is not configured');
        }
        _pool = new Pool({
            connectionString,
            ssl: { rejectUnauthorized: false },
            max: 5,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 15000,
        });
    }
    return _pool;
}

function assertIdent(name: string): string {
    if (!SAFE_IDENT.test(name)) {
        throw new Error(`Invalid SQL identifier: ${name}`);
    }
    return name;
}

function parseSelectSpec(selectStr: string) {
    const raw = (selectStr || '*').trim();
    const relations: Array<{ alias: string; relTable: string; fkCol: string | null; cols: string[] }> = [];
    const baseCols: string[] = [];

    const parts: string[] = [];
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

class NeonQueryBuilder {
    private table: string;
    private operation: 'select' | 'insert' | 'update' | 'delete' = 'select';
    private selectStr = '*';
    private selectOptions: { count?: string } = {};
    private payload: any = null;
    private wheres: Array<{ sql: string; vals: any[] }> = [];
    private orderBy: string | null = null;
    private limitVal: number | null = null;
    private offsetVal: number | null = null;
    private expectSingle = false;

    constructor(table: string) {
        this.table = assertIdent(table);
    }

    select(cols = '*', options: { count?: string } = {}) {
        this.selectStr = cols;
        this.selectOptions = options || {};
        return this;
    }

    insert(rows: any) {
        this.operation = 'insert';
        this.payload = Array.isArray(rows) ? rows : [rows];
        return this;
    }

    update(values: any) {
        this.operation = 'update';
        this.payload = values;
        return this;
    }

    delete() {
        this.operation = 'delete';
        return this;
    }

    eq(col: string, val: any) {
        assertIdent(col);
        this.wheres.push({ sql: `"${col}" = ?`, vals: [val] });
        return this;
    }

    neq(col: string, val: any) {
        assertIdent(col);
        this.wheres.push({ sql: `"${col}" != ?`, vals: [val] });
        return this;
    }

    gt(col: string, val: any) {
        assertIdent(col);
        this.wheres.push({ sql: `"${col}" > ?`, vals: [val] });
        return this;
    }

    gte(col: string, val: any) {
        assertIdent(col);
        this.wheres.push({ sql: `"${col}" >= ?`, vals: [val] });
        return this;
    }

    lt(col: string, val: any) {
        assertIdent(col);
        this.wheres.push({ sql: `"${col}" < ?`, vals: [val] });
        return this;
    }

    lte(col: string, val: any) {
        assertIdent(col);
        this.wheres.push({ sql: `"${col}" <= ?`, vals: [val] });
        return this;
    }

    in(col: string, values: any[]) {
        assertIdent(col);
        const list = Array.isArray(values) ? values : [];
        if (list.length === 0) {
            this.wheres.push({ sql: '1=0', vals: [] });
            return this;
        }
        const ph = list.map(() => '?').join(', ');
        this.wheres.push({ sql: `"${col}" IN (${ph})`, vals: list });
        return this;
    }

    not(col: string, op: string, val: any) {
        assertIdent(col);
        if (op === 'in') {
            const inner = String(val).replace(/^\(/, '').replace(/\)$/, '').trim();
            const list = inner ? inner.split(',').map((s) => s.trim()).filter(Boolean) : [];
            if (list.length > 0) {
                const ph = list.map(() => '?').join(', ');
                this.wheres.push({ sql: `"${col}" NOT IN (${ph})`, vals: list });
            }
        } else if (op === 'eq') {
            this.wheres.push({ sql: `"${col}" != ?`, vals: [val] });
        } else if (op === 'is' && String(val).toLowerCase() === 'null') {
            this.wheres.push({ sql: `"${col}" IS NOT NULL`, vals: [] });
        }
        return this;
    }

    or(expr: string) {
        const clauses: string[] = [];
        const vals: any[] = [];
        for (const item of expr.split(',').map((s) => s.trim()).filter(Boolean)) {
            const m = item.match(/^([a-zA-Z_]\w*)\.(eq|neq|gt|gte|lt|lte)\.(.*)$/);
            if (m) {
                const [, col, op, val] = m;
                assertIdent(col);
                const sqlOp: Record<string, string> = { eq: '=', neq: '!=', gt: '>', gte: '>=', lt: '<', lte: '<=' };
                clauses.push(`"${col}" ${sqlOp[op]} ?`);
                vals.push(val);
            }
        }
        if (clauses.length) {
            this.wheres.push({ sql: `(${clauses.join(' OR ')})`, vals });
        }
        return this;
    }

    order(col: string, opts: { ascending?: boolean } = {}) {
        assertIdent(col);
        const dir = opts && opts.ascending === false ? 'DESC' : 'ASC';
        this.orderBy = `"${col}" ${dir}`;
        return this;
    }

    limit(n: number) {
        this.limitVal = Math.max(0, Number(n) || 0);
        return this;
    }

    range(from: number, to: number) {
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

    private buildWhere(startIndex = 1): { sql: string; params: any[]; nextIndex: number } {
        if (!this.wheres.length) return { sql: '', params: [], nextIndex: startIndex };
        let idx = startIndex;
        const params: any[] = [];
        const parts = this.wheres.map((w) => {
            let s = w.sql;
            for (const v of w.vals) {
                s = s.replace('?', `$${idx++}`);
                params.push(v);
            }
            return s;
        });
        return { sql: `WHERE ${parts.join(' AND ')}`, params, nextIndex: idx };
    }

    private async attachRelations(pool: Pool, rows: any[], relations: any[]) {
        if (!relations.length || !rows.length) return rows;
        const out: any[] = [];
        for (const row of rows) {
            const enriched = { ...row };
            for (const rel of relations) {
                const fk = rel.fkCol || (rel.relTable === 'users' ? 'user_id' : `${rel.relTable.slice(0, -1)}_id`);
                const fkVal = row[fk];
                if (!fkVal) {
                    enriched[rel.alias] = null;
                    continue;
                }
                const colSql = rel.cols.length && !rel.cols.includes('*')
                    ? rel.cols.map((c: string) => `"${assertIdent(c)}"`).join(', ')
                    : '*';
                const res = await pool.query(`SELECT ${colSql} FROM "${rel.relTable}" WHERE "id" = $1 LIMIT 1`, [fkVal]);
                enriched[rel.alias] = res.rows[0] || null;
            }
            out.push(enriched);
        }
        return out;
    }

    private normalizeValue(col: string, val: any) {
        if (val === undefined) return null;
        if (JSON_COLUMNS.has(col) && typeof val !== 'string' && val !== null) {
            return JSON.stringify(val);
        }
        return val;
    }

    async execute() {
        try {
            const pool = getPool();

            if (this.operation === 'select') {
                const spec = parseSelectSpec(this.selectStr);
                const colsToFetch = [...spec.baseCols];
                if (!spec.selectAll) {
                    for (const rel of spec.relations) {
                        const fk = rel.fkCol || (rel.relTable === 'users' ? 'user_id' : `${rel.relTable.slice(0, -1)}_id`);
                        if (!colsToFetch.includes(fk)) colsToFetch.push(fk);
                    }
                }
                const colSql = spec.selectAll ? '*' : colsToFetch.map((c) => `"${c}"`).join(', ');
                const { sql: whereSql, params } = this.buildWhere(1);

                let count: number | null = null;
                if (this.selectOptions?.count === 'exact') {
                    const cRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM "${this.table}" ${whereSql}`, params);
                    count = cRes.rows[0]?.cnt ?? 0;
                }

                let sql = `SELECT ${colSql} FROM "${this.table}" ${whereSql}`;
                if (this.orderBy) sql += ` ORDER BY ${this.orderBy}`;
                if (this.limitVal !== null) sql += ` LIMIT ${this.limitVal}`;
                if (this.offsetVal !== null) sql += ` OFFSET ${this.offsetVal}`;

                const res = await pool.query(sql, params);
                const rows = await this.attachRelations(pool, res.rows, spec.relations);

                if (this.expectSingle) {
                    return { data: rows[0] || null, error: null, count: count ?? rows.length };
                }
                return { data: rows, error: null, count: count ?? rows.length };
            }

            if (this.operation === 'insert') {
                const inserted: any[] = [];
                for (const row of this.payload) {
                    const keys = Object.keys(row).filter((k) => SAFE_IDENT.test(k) && row[k] !== undefined);
                    const colsSql = keys.map((k) => `"${k}"`).join(', ');
                    const ph = keys.map((_, i) => `$${i + 1}`).join(', ');
                    const vals = keys.map((k) => this.normalizeValue(k, row[k]));
                    const res = await pool.query(
                        `INSERT INTO "${this.table}" (${colsSql}) VALUES (${ph}) RETURNING *`,
                        vals
                    );
                    if (res.rows[0]) inserted.push(res.rows[0]);
                }
                return { data: this.expectSingle ? inserted[0] || null : inserted, error: null, count: inserted.length };
            }

            if (this.operation === 'update') {
                const keys = Object.keys(this.payload || {}).filter((k) => SAFE_IDENT.test(k) && this.payload[k] !== undefined);
                if (!keys.length) return { data: this.expectSingle ? null : [], error: null, count: 0 };
                const setParts = keys.map((k, i) => `"${k}" = $${i + 1}`);
                const setVals = keys.map((k) => this.normalizeValue(k, this.payload[k]));
                const { sql: whereSql, params } = this.buildWhere(keys.length + 1);
                const res = await pool.query(
                    `UPDATE "${this.table}" SET ${setParts.join(', ')} ${whereSql} RETURNING *`,
                    [...setVals, ...params]
                );
                return { data: this.expectSingle ? res.rows[0] || null : res.rows, error: null, count: res.rowCount ?? res.rows.length };
            }

            if (this.operation === 'delete') {
                const { sql: whereSql, params } = this.buildWhere(1);
                const res = await pool.query(`DELETE FROM "${this.table}" ${whereSql} RETURNING *`, params);
                return { data: this.expectSingle ? res.rows[0] || null : res.rows, error: null, count: res.rowCount ?? res.rows.length };
            }

            return { data: null, error: { message: `Unsupported operation: ${this.operation}` }, count: 0 };
        } catch (error: any) {
            return { data: null, error: { message: error.message, code: error.code || 'NEON_PG_ERROR' }, count: 0 };
        }
    }

    then<TResult1 = any, TResult2 = never>(
        onfulfilled?: ((value: any) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
    ) {
        return this.execute().then(onfulfilled, onrejected);
    }
}

const aliasToHash = new Map<string, string>();

export const neonClient = {
    isNeon: true,
    database: {
        from(table: string) {
            return new NeonQueryBuilder(table);
        },
    },
    storage: {
        from(_bucketName: string) {
            return {
                async upload(fileName: string, fileData: any) {
                    try {
                        const stored = await storeNeonMedia(fileData);
                        aliasToHash.set(fileName, stored.hash);
                        return { data: { path: fileName, hash: stored.hash, url: stored.url, deduplicated: stored.deduplicated }, error: null };
                    } catch (err: any) {
                        return { data: null, error: { message: err.message } };
                    }
                },
                getPublicUrl(fileName: string) {
                    const hash = aliasToHash.get(fileName);
                    return hash ? `/api/media/${hash}` : `/api/media/${fileName}`;
                },
            };
        },
    },
};

export async function storeNeonMedia(input: any) {
    const pool = getPool();
    let rawBuffer: Buffer;
    if (Buffer.isBuffer(input)) rawBuffer = input;
    else if (input instanceof Uint8Array) rawBuffer = Buffer.from(input);
    else if (typeof input === 'string') rawBuffer = Buffer.from(input);
    else if (input && typeof input.arrayBuffer === 'function') rawBuffer = Buffer.from(await input.arrayBuffer());
    else throw new Error('Unsupported media buffer input');

    let finalBuffer = rawBuffer;
    let mimeType = 'image/webp';
    try {
        // Compress & strip EXIF metadata via Sharp (same efficiency goals as Meta image ladder)
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const sharp = require('sharp');
        finalBuffer = await sharp(rawBuffer)
            .rotate()
            .resize(1080, null, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 80, effort: 4 })
            .toBuffer();
    } catch {
        mimeType = 'application/octet-stream';
    }

    const hash = crypto.createHash('sha256').update(finalBuffer).digest('hex');
    const existing = await pool.query('SELECT hash, original_size, stored_size FROM media_blobs WHERE hash = $1 LIMIT 1', [hash]);
    if (existing.rows[0]) {
        await pool.query('UPDATE media_blobs SET ref_count = ref_count + 1 WHERE hash = $1', [hash]);
        return {
            hash,
            url: `/api/media/${hash}`,
            deduplicated: true,
            originalSize: existing.rows[0].original_size,
            storedSize: existing.rows[0].stored_size,
        };
    }

    await pool.query(
        'INSERT INTO media_blobs (hash, mime_type, data, original_size, stored_size, ref_count) VALUES ($1, $2, $3, $4, $5, 1)',
        [hash, mimeType, finalBuffer, rawBuffer.length, finalBuffer.length]
    );
    return {
        hash,
        url: `/api/media/${hash}`,
        deduplicated: false,
        originalSize: rawBuffer.length,
        storedSize: finalBuffer.length,
    };
}

export async function getNeonMedia(hash: string) {
    const pool = getPool();
    const res = await pool.query('SELECT hash, mime_type, data FROM media_blobs WHERE hash = $1 LIMIT 1', [hash]);
    return res.rows[0] || null;
}

export async function getNeonMediaStats() {
    const pool = getPool();
    const res = await pool.query(`
        SELECT
            COUNT(*)::int AS "uniqueAssets",
            COALESCE(SUM(ref_count), 0)::int AS "totalReferences",
            COALESCE(SUM(original_size), 0)::bigint AS "totalOriginalBytes",
            COALESCE(SUM(stored_size), 0)::bigint AS "totalStoredBytes",
            COALESCE(SUM(original_size::bigint * ref_count::bigint), 0)::bigint AS "logicalBytes"
        FROM media_blobs
    `);
    const r = res.rows[0] || {};
    const uniqueAssets = Number(r.uniqueAssets || 0);
    const totalReferences = Number(r.totalReferences || 0);
    const logical = Number(r.logicalBytes || 0);
    const stored = Number(r.totalStoredBytes || 0);
    return {
        engine: 'neon-postgres-content-addressed',
        uniqueAssets,
        totalReferences,
        dedupHits: Math.max(0, totalReferences - uniqueAssets),
        totalOriginalMB: Math.round((Number(r.totalOriginalBytes || 0) / 1024 / 1024) * 1000) / 1000,
        totalStoredMB: Math.round((stored / 1024 / 1024) * 1000) / 1000,
        efficiencySavingsPct: logical > 0 ? Math.round(((logical - stored) / logical) * 1000) / 10 : 0,
    };
}
