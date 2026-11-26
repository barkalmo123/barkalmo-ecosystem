# @barkalmo/db — JavaScript SDK (v0.3)

```js
import { BarkalmoClient } from "@barkalmo/db";
const db = new BarkalmoClient({ baseUrl: "https://db.barkalmo.co.ke", apiKey: process.env.BARKALMO_API_KEY });

const { _id } = await db.insert("customers", { name: "Amina", city: "Bungoma" });
await db.createIndex("customers", "city");
const rows = await db.find("customers", { where: { city: "Bungoma", age: { $gte: 18 } }, limit: 50 });
const r = await db.query("SELECT name FROM customers WHERE city = 'Bungoma' ORDER BY name LIMIT 10");
await db.transaction([{ op: "put", collection: "orders", id: "o1", document: { total: 10 } }, { op: "delete", collection: "customers", id: _id }]);
```

Errors are `BarkalmoError` with `status`, `code` (e.g. `QUOTA_EXCEEDED`, `RATE_LIMITED`, `UNIQUE_VIOLATION`) and `retryAfter`.
429 responses are retried automatically (they were rejected before processing); network errors and 503 are retried only for GET/PUT/DELETE.
**Never put an API key in browser code.** Use `BarkalmoAccount` to manage projects, keys and revocation.
