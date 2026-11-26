import crypto from "node:crypto";
import { EngineError } from "./errors.js";
import { getField, isForbiddenField } from "./filter.js";

/**
 * Barkalmo SQL-like query language (a deliberately small subset; NOT full SQL).
 *
 *   SELECT * | COUNT(*) | f1, f2 FROM coll [WHERE expr] [ORDER BY f [ASC|DESC]] [LIMIT n [OFFSET m]]
 *   INSERT INTO coll VALUES {json}              INSERT INTO coll (a, b) VALUES (1, 'x'), (2, 'y')
 *   UPDATE coll SET a = 1, b = 'x' WHERE expr   DELETE FROM coll WHERE expr
 *   CREATE [UNIQUE] INDEX ON coll (field)       SHOW COLLECTIONS      SHOW INDEXES ON coll
 *   EXPLAIN SELECT|UPDATE|DELETE ...
 * expr: AND / OR / NOT / parentheses over  field (=|!=|<>|<|<=|>|>=) value,  field [NOT] IN (...),
 *       field BETWEEN a AND b, field LIKE 'pat%', field IS [NOT] NULL.   Fields are top-level only.
 * UPDATE and DELETE require a WHERE clause and may touch at most 100 documents per statement.
 */

const KEYWORDS = new Set(["SELECT", "FROM", "WHERE", "AND", "OR", "NOT", "IN", "BETWEEN", "LIKE", "IS", "NULL", "TRUE", "FALSE", "ORDER", "BY", "ASC", "DESC", "LIMIT", "OFFSET", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE", "CREATE", "UNIQUE", "INDEX", "ON", "SHOW", "COLLECTIONS", "INDEXES", "EXPLAIN", "COUNT"]);
const MAX_SQL = 100_000;
const MAX_ROWS = 1000;
const DEFAULT_ROWS = 100;
const MAX_MUTATION = 100;
const MAX_SORT = 100_000;

const bad = (msg, pos) => new EngineError(pos === undefined ? msg : `${msg} (at position ${pos})`, "INVALID");

function tokenize(sql) {
  if (typeof sql !== "string" || !sql.trim()) throw bad("Empty query");
  if (sql.length > MAX_SQL) throw bad("Query too long");
  const tokens = [];
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "-" && sql[i + 1] === "-") { while (i < sql.length && sql[i] !== "\n") i++; continue; }
    const start = i;
    if (c === "'") {
      let s = ""; i++;
      for (;;) {
        if (i >= sql.length) throw bad("Unterminated string", start);
        if (sql[i] === "'") { if (sql[i + 1] === "'") { s += "'"; i += 2; continue; } i++; break; }
        s += sql[i++];
      }
      tokens.push({ t: "str", v: s, pos: start }); continue;
    }
    if (c === "{") {
      let depth = 0, inStr = false;
      for (; i < sql.length; i++) {
        const ch = sql[i];
        if (inStr) { if (ch === "\\") i++; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') inStr = true;
        else if (ch === "{") depth++;
        else if (ch === "}" && --depth === 0) { i++; break; }
      }
      if (depth !== 0) throw bad("Unterminated JSON object", start);
      let v;
      try { v = JSON.parse(sql.slice(start, i)); } catch { throw bad("Invalid JSON object literal", start); }
      tokens.push({ t: "json", v, pos: start }); continue;
    }
    const num = /^-?\d+(\.\d+)?([eE][+-]?\d+)?/.exec(sql.slice(i));
    if (num && (c !== "-" || !tokens.length || ["punct", "kw"].includes(tokens.at(-1).t))) {
      tokens.push({ t: "num", v: Number(num[0]), pos: start }); i += num[0].length; continue;
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(sql.slice(i));
    if (id) {
      const up = id[0].toUpperCase();
      tokens.push(KEYWORDS.has(up) ? { t: "kw", v: up, raw: id[0], pos: start } : { t: "id", v: id[0], pos: start });
      i += id[0].length; continue;
    }
    const two = sql.slice(i, i + 2);
    if (["<=", ">=", "<>", "!="].includes(two)) { tokens.push({ t: "punct", v: two, pos: start }); i += 2; continue; }
    if ("(),*=<>;".includes(c)) { tokens.push({ t: "punct", v: c, pos: start }); i++; continue; }
    throw bad(`Unexpected character '${c}'`, start);
  }
  tokens.push({ t: "eof", pos: sql.length });
  return tokens;
}

class Parser {
  constructor(tokens) { this.tokens = tokens; this.i = 0; }
  peek() { return this.tokens[this.i]; }
  next() { return this.tokens[this.i++]; }
  isKw(v) { const t = this.peek(); return t.t === "kw" && t.v === v; }
  isPunct(v) { const t = this.peek(); return t.t === "punct" && t.v === v; }
  eatKw(v) { if (this.isKw(v)) { this.i++; return true; } return false; }
  eatPunct(v) { if (this.isPunct(v)) { this.i++; return true; } return false; }
  expectKw(v) { if (!this.eatKw(v)) throw bad(`Expected ${v}`, this.peek().pos); }
  expectPunct(v) { if (!this.eatPunct(v)) throw bad(`Expected '${v}'`, this.peek().pos); }
  ident() {
    const t = this.next();
    if (t.t === "id") return t.v;
    if (t.t === "kw" && !["SELECT", "FROM", "WHERE"].includes(t.v)) return t.raw; // allow e.g. a field called "count"
    throw bad("Expected a name", t.pos);
  }
  /** A document field name (stricter than a collection name: no prototype-chain names). */
  field() {
    const pos = this.peek().pos;
    const name = this.ident();
    if (isForbiddenField(name)) throw bad(`"${name}" is not allowed as a field name`, pos);
    return name;
  }
  value() {
    const t = this.next();
    if (t.t === "str" || t.t === "num") return t.v;
    if (t.t === "kw" && t.v === "NULL") return null;
    if (t.t === "kw" && t.v === "TRUE") return true;
    if (t.t === "kw" && t.v === "FALSE") return false;
    throw bad("Expected a literal value", t.pos);
  }
  valueList() {
    this.expectPunct("(");
    const out = [this.value()];
    while (this.eatPunct(",")) out.push(this.value());
    this.expectPunct(")");
    return out;
  }

  statement() {
    const stmt = this.#statement();
    this.eatPunct(";");
    if (this.peek().t !== "eof") throw bad("Unexpected input after statement", this.peek().pos);
    return stmt;
  }

  #statement() {
    if (this.eatKw("EXPLAIN")) {
      const inner = this.#statement();
      if (!["select", "update", "delete"].includes(inner.type)) throw bad("EXPLAIN supports SELECT, UPDATE and DELETE");
      return { type: "explain", inner };
    }
    if (this.eatKw("SELECT")) return this.#select();
    if (this.eatKw("INSERT")) return this.#insert();
    if (this.eatKw("UPDATE")) return this.#update();
    if (this.eatKw("DELETE")) { this.expectKw("FROM"); const c = this.ident(); return { type: "delete", collection: c, where: this.#requireWhere("DELETE") }; }
    if (this.eatKw("CREATE")) {
      const unique = this.eatKw("UNIQUE");
      this.expectKw("INDEX"); this.expectKw("ON");
      const collection = this.ident(); this.expectPunct("(");
      const field = this.field(); this.expectPunct(")");
      return { type: "create_index", collection, field, unique };
    }
    if (this.eatKw("SHOW")) {
      if (this.eatKw("COLLECTIONS")) return { type: "show_collections" };
      this.expectKw("INDEXES"); this.expectKw("ON");
      return { type: "show_indexes", collection: this.ident() };
    }
    throw bad("Expected SELECT, INSERT, UPDATE, DELETE, CREATE INDEX, SHOW or EXPLAIN", this.peek().pos);
  }

  #select() {
    const stmt = { type: "select", columns: "*", count: false };
    if (this.eatKw("COUNT")) { this.expectPunct("("); this.expectPunct("*"); this.expectPunct(")"); stmt.count = true; }
    else if (!this.eatPunct("*")) {
      stmt.columns = [this.field()];
      while (this.eatPunct(",")) stmt.columns.push(this.field());
    }
    this.expectKw("FROM");
    stmt.collection = this.ident();
    if (this.eatKw("WHERE")) stmt.where = this.#or();
    if (this.eatKw("ORDER")) {
      this.expectKw("BY"); stmt.orderBy = { field: this.field(), desc: false };
      if (this.eatKw("DESC")) stmt.orderBy.desc = true; else this.eatKw("ASC");
    }
    if (this.eatKw("LIMIT")) {
      stmt.limit = this.#int("LIMIT");
      if (this.eatKw("OFFSET")) stmt.offset = this.#int("OFFSET");
    } else if (this.eatKw("OFFSET")) stmt.offset = this.#int("OFFSET");
    return stmt;
  }

  #int(what) {
    const t = this.next();
    if (t.t !== "num" || !Number.isInteger(t.v) || t.v < 0) throw bad(`${what} must be a non-negative integer`, t.pos);
    return t.v;
  }

  #insert() {
    this.expectKw("INTO");
    const collection = this.ident();
    if (this.peek().t === "punct" && this.peek().v === "(") {
      this.expectPunct("(");
      const cols = [this.field()];
      while (this.eatPunct(",")) cols.push(this.field());
      this.expectPunct(")");
      this.expectKw("VALUES");
      const rows = [];
      do {
        const vals = this.valueList();
        if (vals.length !== cols.length) throw bad(`Expected ${cols.length} values but got ${vals.length}`);
        rows.push(Object.fromEntries(cols.map((c, i) => [c, vals[i]])));
      } while (this.eatPunct(","));
      return { type: "insert", collection, rows };
    }
    this.expectKw("VALUES");
    const t = this.next();
    if (t.t !== "json" || !t.v || typeof t.v !== "object" || Array.isArray(t.v)) throw bad("Expected VALUES {json object} or VALUES (...)", t.pos);
    return { type: "insert", collection, rows: [t.v] };
  }

  #update() {
    const collection = this.ident();
    this.expectKw("SET");
    const set = Object.create(null);
    do {
      const f = this.field(); this.expectPunct("=");
      if (f === "_id") throw bad("_id cannot be updated");
      set[f] = this.value();
    } while (this.eatPunct(","));
    return { type: "update", collection, set, where: this.#requireWhere("UPDATE") };
  }

  #requireWhere(what) {
    if (!this.eatKw("WHERE")) throw bad(`${what} requires a WHERE clause`, this.peek().pos);
    return this.#or();
  }

  #or() {
    const parts = [this.#and()];
    while (this.eatKw("OR")) parts.push(this.#and());
    return parts.length === 1 ? parts[0] : { t: "or", parts };
  }
  #and() {
    const parts = [this.#not()];
    while (this.eatKw("AND")) parts.push(this.#not());
    return parts.length === 1 ? parts[0] : { t: "and", parts };
  }
  #not() { return this.eatKw("NOT") ? { t: "not", part: this.#not() } : this.#primary(); }
  #primary() {
    if (this.eatPunct("(")) { const e = this.#or(); this.expectPunct(")"); return e; }
    const field = this.field();
    if (this.eatKw("IS")) { const neg = this.eatKw("NOT"); this.expectKw("NULL"); return { t: "null", field, neg }; }
    if (this.isKw("NOT")) { this.i++; this.expectKw("IN"); return { t: "in", field, values: this.valueList(), neg: true }; }
    if (this.eatKw("IN")) return { t: "in", field, values: this.valueList(), neg: false };
    if (this.eatKw("BETWEEN")) { const lo = this.value(); this.expectKw("AND"); return { t: "between", field, lo, hi: this.value() }; }
    if (this.eatKw("LIKE")) { const p = this.next(); if (p.t !== "str") throw bad("LIKE needs a string pattern", p.pos); if (p.v.length > 200 || (p.v.match(/%/g) || []).length > 4) throw bad("LIKE patterns are limited to 200 characters and 4 % wildcards", p.pos); return { t: "like", field, pattern: p.v }; }
    const op = this.next();
    if (op.t !== "punct" || !["=", "!=", "<>", "<", "<=", ">", ">="].includes(op.v)) throw bad("Expected a comparison operator", op.pos);
    return { t: "cmp", field, op: op.v === "<>" ? "!=" : op.v, value: this.value() };
  }
}

export function parseSql(sql) { return new Parser(tokenize(sql)).statement(); }

// ---------------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------------
const sameType = (a, b) => typeof a === typeof b && (typeof a === "number" || typeof a === "string");
const likeRegex = pattern => new RegExp("^" + pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".") + "$", "s");

function compile(node) {
  const val = (doc, id, field) => getField(doc, field, id);
  switch (node.t) {
    case "and": { const fs = node.parts.map(compile); return (d, i) => fs.every(f => f(d, i)); }
    case "or": { const fs = node.parts.map(compile); return (d, i) => fs.some(f => f(d, i)); }
    case "not": { const f = compile(node.part); return (d, i) => !f(d, i); }
    case "null": return (d, i) => { const v = val(d, i, node.field); const isNull = v === null || v === undefined; return node.neg ? !isNull : isNull; };
    case "in": return (d, i) => node.values.includes(val(d, i, node.field)) !== node.neg;
    case "between": return (d, i) => { const v = val(d, i, node.field); return sameType(v, node.lo) && sameType(v, node.hi) && v >= node.lo && v <= node.hi; };
    case "like": { const re = likeRegex(node.pattern); return (d, i) => { const v = val(d, i, node.field); return typeof v === "string" && re.test(v); }; }
    case "cmp": return (d, i) => {
      const v = val(d, i, node.field), t = node.value;
      switch (node.op) {
        case "=": return v === t;
        case "!=": return v !== t;
        case "<": return sameType(v, t) && v < t;
        case "<=": return sameType(v, t) && v <= t;
        case ">": return sameType(v, t) && v > t;
        default: return sameType(v, t) && v >= t;
      }
    };
    default: throw bad("Unsupported expression");
  }
}

/** Extract the sargable part of the WHERE tree as an engine where-object (a superset filter). */
function pushdown(node) {
  const where = Object.create(null);   // no prototype: user-controlled keys can never reach Object.prototype
  if (!node) return where;
  const conjuncts = node.t === "and" ? node.parts : [node];
  const rangeable = v => (typeof v === "number" && Number.isFinite(v)) || typeof v === "string";
  const merge = (field, key, v) => {
    const cur = Object.hasOwn(where, field) ? where[field] : undefined;
    if (cur === undefined) where[field] = { [key]: v };
    else if (cur !== null && typeof cur === "object" && !Array.isArray(cur) && !Object.hasOwn(cur, key)) cur[key] = v;
  };
  for (const c of conjuncts) {
    if (c.t === "cmp" && c.op === "=") { if (!Object.hasOwn(where, c.field)) where[c.field] = c.value; }
    else if (c.t === "cmp" && rangeable(c.value) && c.op !== "!=") merge(c.field, { "<": "$lt", "<=": "$lte", ">": "$gt", ">=": "$gte" }[c.op], c.value);
    else if (c.t === "between" && rangeable(c.lo) && rangeable(c.hi)) { merge(c.field, "$gte", c.lo); merge(c.field, "$lte", c.hi); }
    else if (c.t === "in" && !c.neg && c.values.length <= 1000) merge(c.field, "$in", c.values);
  }
  // a field that ended up holding both an equality and extra conditions keeps only the equality (still a superset)
  return where;
}

const rank = v => (typeof v === "number" ? 0 : typeof v === "string" ? 1 : typeof v === "boolean" ? 2 : v === null ? 3 : 4);
function compareValues(a, b, desc) {
  const ra = rank(a), rb = rank(b);
  if (ra >= 3 || rb >= 3) return ra - rb;           // null/missing always sort last
  if (ra !== rb) return desc ? rb - ra : ra - rb;
  const c = a < b ? -1 : a > b ? 1 : 0;
  return desc ? -c : c;
}

/**
 * Execute one statement for a project.
 * options: { allowWrite, beforeTransact(ops), maxRows }
 */
export function executeSql(engine, project, sql, options = {}) {
  const started = process.hrtime.bigint();
  const stmt = parseSql(sql);
  const elapsed = () => Number(process.hrtime.bigint() - started) / 1e6;
  const requireWrite = () => { if (!options.allowWrite) throw new EngineError("This statement modifies data; the API key or session needs write access", "FORBIDDEN"); };
  const commit = ops => { options.beforeTransact?.(ops); return engine.transact(ops); };

  const matches = (collection, whereNode, limit = Infinity) => {
    const predicate = whereNode ? compile(whereNode) : () => true;
    const out = [];
    for (const [id, doc] of engine.iterate(project, collection, pushdown(whereNode))) {
      if (!predicate(doc, id)) continue;
      out.push([id, doc]);
      if (out.length >= limit) break;
    }
    return out;
  };

  const run = s => {
    switch (s.type) {
      case "select": {
        const plan = engine.explain(project, s.collection, pushdown(s.where));
        if (s.count) {
          const n = matches(s.collection, s.where).length;
          return { statement: "select", columns: ["count"], rows: [{ count: n }], rowCount: 1, plan };
        }
        const limit = Math.min(s.limit ?? DEFAULT_ROWS, options.maxRows ?? MAX_ROWS);
        const offset = s.offset ?? 0;
        let rows;
        if (s.orderBy) {
          const all = matches(s.collection, s.where, MAX_SORT + 1);
          if (all.length > MAX_SORT) throw bad(`Too many rows to sort (more than ${MAX_SORT}); add a more selective WHERE clause`);
          const f = s.orderBy.field;
          all.sort((a, b) => compareValues(getField(a[1], f, a[0]), getField(b[1], f, b[0]), s.orderBy.desc));
          rows = all.slice(offset, offset + limit);
        } else rows = matches(s.collection, s.where, offset + limit).slice(offset);
        const out = rows.map(([id, doc]) => {
          if (s.columns === "*") return { _id: id, ...structuredClone(doc) };
          const r = { _id: id };
          for (const c of s.columns) if (c !== "_id" && Object.hasOwn(doc, c)) r[c] = structuredClone(doc[c]);
          return r;
        });
        return { statement: "select", columns: s.columns === "*" ? ["*"] : ["_id", ...s.columns.filter(c => c !== "_id")], rows: out, rowCount: out.length, plan, truncatedToLimit: (s.limit ?? DEFAULT_ROWS) > limit };
      }
      case "insert": {
        requireWrite();
        if (s.rows.length > MAX_MUTATION) throw bad(`INSERT supports at most ${MAX_MUTATION} rows per statement`);
        const ops = s.rows.map(row => {
          const { _id, ...document } = row;
          const id = _id === undefined ? crypto.randomUUID() : String(_id);
          if (_id !== undefined && engine.get(project, s.collection, id) !== null) throw new EngineError(`Document ${id} already exists in ${s.collection}`, "CONFLICT");
          return { op: "put", project, collection: s.collection, id, document };
        });
        const r = commit(ops);
        return { statement: "insert", affected: ops.length, ids: ops.map(o => o.id), lsn: r.lsn };
      }
      case "update": {
        requireWrite();
        const found = matches(s.collection, s.where, MAX_MUTATION + 1);
        if (found.length > MAX_MUTATION) throw bad(`UPDATE would change more than ${MAX_MUTATION} documents; narrow the WHERE clause`);
        if (!found.length) return { statement: "update", affected: 0 };
        const r = commit(found.map(([id, doc]) => ({ op: "put", project, collection: s.collection, id, document: { ...doc, ...s.set } })));
        return { statement: "update", affected: found.length, lsn: r.lsn };
      }
      case "delete": {
        requireWrite();
        const found = matches(s.collection, s.where, MAX_MUTATION + 1);
        if (found.length > MAX_MUTATION) throw bad(`DELETE would remove more than ${MAX_MUTATION} documents; narrow the WHERE clause`);
        if (!found.length) return { statement: "delete", affected: 0 };
        const r = commit(found.map(([id]) => ({ op: "delete", project, collection: s.collection, id })));
        return { statement: "delete", affected: found.length, lsn: r.lsn };
      }
      case "create_index": {
        requireWrite();
        options.beforeIndex?.();
        return { statement: "create_index", ...engine.createIndex(project, s.collection, s.field, { unique: s.unique }) };
      }
      case "show_collections": {
        const rows = engine.listCollections(project).map(collection => ({ collection }));
        return { statement: "show_collections", columns: ["collection"], rows, rowCount: rows.length };
      }
      case "show_indexes": {
        const rows = engine.listIndexes(project, s.collection);
        return { statement: "show_indexes", columns: ["field", "unique", "entries", "bytes"], rows, rowCount: rows.length };
      }
      case "explain": {
        const inner = s.inner;
        return { statement: "explain", plan: engine.explain(project, inner.collection, pushdown(inner.where)), pushedDown: pushdown(inner.where), target: inner.type };
      }
      default: throw bad("Unsupported statement");
    }
  };
  const result = run(stmt);
  result.elapsedMs = Math.round(elapsed() * 100) / 100;
  return result;
}

// ---------------------------------------------------------------------------------
// Scripts: several statements separated by ';' (strings and JSON literals may contain ';')
// ---------------------------------------------------------------------------------
const MAX_SCRIPT_STATEMENTS = 50;

export function splitStatements(sql) {
  if (typeof sql !== "string" || !sql.trim()) return [];
  const tokens = tokenize(sql);                       // validates strings/JSON and gives positions
  const parts = [];
  let start = 0;
  const push = text => { const t = text.trim(); if (t && tokenize(t).length > 1) parts.push(t); };   // skips comment-only/empty parts
  for (const t of tokens) if (t.t === "punct" && t.v === ";") { push(sql.slice(start, t.pos)); start = t.pos + 1; }
  push(sql.slice(start));
  return parts;
}

/**
 * Runs several statements one after another (each statement is its own transaction - a script is NOT atomic).
 * Stops at the first error unless options.continueOnError. Returns { statements, executed, failed, results }.
 */
export function executeScript(engine, project, sql, options = {}) {
  const stmts = splitStatements(sql);
  if (!stmts.length) throw bad("The script is empty");
  if (stmts.length > MAX_SCRIPT_STATEMENTS) throw bad(`A script can contain at most ${MAX_SCRIPT_STATEMENTS} statements (found ${stmts.length})`);
  const results = [];
  let executed = 0, failed = 0, stopped = false;
  for (const [index, stmt] of stmts.entries()) {
    const label = stmt.length > 300 ? stmt.slice(0, 300) + "…" : stmt;
    if (stopped) { results.push({ index, sql: label, skipped: true }); continue; }
    try { results.push({ index, sql: label, ok: true, result: executeSql(engine, project, stmt, options) }); executed++; }
    catch (e) {
      if (!(e instanceof EngineError)) throw e;
      failed++; results.push({ index, sql: label, ok: false, error: { message: e.message, code: e.code } });
      if (!options.continueOnError) stopped = true;
    }
  }
  return { statements: stmts.length, executed, failed, stopped, results };
}
