import { EngineError } from "./errors.js";

const FIELD_RE = /^[a-zA-Z0-9_]{1,100}$/;
const OPS = new Set(["$gt", "$gte", "$lt", "$lte", "$ne", "$in", "$nin", "$exists"]);

/** Names that would touch the prototype chain if ever used as object keys. Never valid as field names. */
const FORBIDDEN_FIELDS = new Set(["__proto__", "constructor", "prototype"]);
export const isForbiddenField = f => FORBIDDEN_FIELDS.has(f);

/** Own-property read: a document that lacks the field yields undefined, never something inherited from Object.prototype. */
export const getField = (doc, field, id) => (field === "_id" ? id : Object.hasOwn(doc, field) ? doc[field] : undefined);

export const isPrimitive = v => v === null || ["string", "number", "boolean"].includes(typeof v);
const isRangeable = v => (typeof v === "number" && Number.isFinite(v)) || typeof v === "string";
export const isOperatorMap = c => c !== null && typeof c === "object" && !Array.isArray(c);

/** Validates a where-object and returns it (or {} when undefined). Throws EngineError(INVALID). */
export function validateWhere(where) {
  if (where === undefined || where === null) return {};
  if (typeof where !== "object" || Array.isArray(where)) throw new EngineError("Invalid where filter: must be an object", "INVALID");
  const entries = Object.entries(where);
  if (entries.length > 50) throw new EngineError("Invalid where filter: too many conditions (max 50)", "INVALID");
  for (const [field, cond] of entries) {
    if (!FIELD_RE.test(field) || isForbiddenField(field)) throw new EngineError(`Invalid where field name: ${field}`, "INVALID");
    if (!isOperatorMap(cond)) continue;
    for (const [op, target] of Object.entries(cond)) {
      if (!OPS.has(op)) throw new EngineError(`Invalid operator ${op}`, "INVALID");
      if (["$gt", "$gte", "$lt", "$lte"].includes(op) && !isRangeable(target)) throw new EngineError(`Invalid operand for ${op}: must be a number or string`, "INVALID");
      if ((op === "$in" || op === "$nin") && (!Array.isArray(target) || target.length > 1000 || !target.every(isPrimitive))) {
        throw new EngineError(`Invalid operand for ${op}: must be an array of up to 1000 primitive values`, "INVALID");
      }
      if (op === "$exists" && typeof target !== "boolean") throw new EngineError("Invalid operand for $exists: must be boolean", "INVALID");
    }
  }
  return where;
}

function sameType(a, b) { return typeof a === typeof b && (typeof a === "number" || typeof a === "string"); }

export function matchCondition(value, cond) {
  if (!isOperatorMap(cond)) {
    if (Array.isArray(cond)) return Array.isArray(value) && JSON.stringify(value) === JSON.stringify(cond);
    return value === cond;
  }
  for (const [op, target] of Object.entries(cond)) {
    let ok;
    switch (op) {
      case "$gt": ok = sameType(value, target) && value > target; break;
      case "$gte": ok = sameType(value, target) && value >= target; break;
      case "$lt": ok = sameType(value, target) && value < target; break;
      case "$lte": ok = sameType(value, target) && value <= target; break;
      case "$ne": ok = value !== target; break;
      case "$in": ok = target.includes(value); break;
      case "$nin": ok = !target.includes(value); break;
      case "$exists": ok = (value !== undefined) === target; break;
      default: ok = false;
    }
    if (!ok) return false;
  }
  return true;
}

export function matchWhere(doc, where, id) {
  for (const [field, cond] of Object.entries(where)) {
    if (!matchCondition(getField(doc, field, id), cond)) return false;
  }
  return true;
}
