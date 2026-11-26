export type BarkalmoScope = "read" | "write";
export type BarkalmoRole = "owner" | "admin" | "developer" | "viewer";
export interface BarkalmoError { error: string; code?: string; details?: unknown }
export interface BarkalmoDocument { _id?: string; [field: string]: unknown }
export interface BarkalmoQueryOptions { where?: Record<string, unknown>; limit?: number; offset?: number }
export interface BarkalmoListResponse<T extends BarkalmoDocument = BarkalmoDocument> { data: T[]; total?: number; limit?: number; offset?: number }
export type BarkalmoTransactionOperation =
  | { op: "put"; collection: string; id: string; document: BarkalmoDocument }
  | { op: "delete"; collection: string; id: string };
export interface BarkalmoTransactionRequest { operations: BarkalmoTransactionOperation[] }
export interface BarkalmoApiKey { id: string; name: string; scopes: BarkalmoScope[]; active: boolean; createdAt?: string; expiresAt?: string | null; revokedAt?: string | null }
export interface BarkalmoClientOptions { url: string; apiKey: string; timeoutMs?: number; fetch?: typeof fetch }
export interface BarkalmoRequestOptions { signal?: AbortSignal }
export declare class BarkalmoErrorException extends Error { readonly status: number; readonly code?: string; readonly details?: unknown }
export declare class BarkalmoClient {
  constructor(options: BarkalmoClientOptions);
  listCollections(options?: BarkalmoRequestOptions): Promise<{ collections: string[] }>;
  insert<T extends BarkalmoDocument = BarkalmoDocument>(collection: string, document: T, options?: BarkalmoRequestOptions): Promise<T & { _id: string }>;
  get<T extends BarkalmoDocument = BarkalmoDocument>(collection: string, id: string, options?: BarkalmoRequestOptions): Promise<T | null>;
  update<T extends BarkalmoDocument = BarkalmoDocument>(collection: string, id: string, document: T, options?: BarkalmoRequestOptions): Promise<T>;
  delete(collection: string, id: string, options?: BarkalmoRequestOptions): Promise<{ deleted: boolean }>;
  find<T extends BarkalmoDocument = BarkalmoDocument>(collection: string, query?: BarkalmoQueryOptions, options?: BarkalmoRequestOptions): Promise<BarkalmoListResponse<T>>;
  transact(request: BarkalmoTransactionRequest, options?: BarkalmoRequestOptions): Promise<{ operations: number }>;
  query<T = Record<string, unknown>>(sql: string, options?: BarkalmoRequestOptions): Promise<{ rows: T[]; rowCount: number }>;
}
