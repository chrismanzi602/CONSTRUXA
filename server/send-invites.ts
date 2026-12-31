import { db } from './src/db.js';
import { sendInvite } from './src/invites.js';
const r = await db.query("SELECT * FROM employees WHERE data->>'status'='invited'");
for (const e of r.rows) { await sendInvite(e); console.log('Invited', e.email); }
await db.end();
