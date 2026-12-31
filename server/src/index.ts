import { supplierApi } from './supplier.js';
import { forgot, resetIfToken } from './reset.js';
import { activate } from './invites.js';
import 'dotenv/config';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { ErrorRequestHandler } from 'express';
import { auth, registerCompany } from './auth.js';
import { db } from './db.js';
import { api } from './projects.js';

const app = express();
app.use(cors({ origin: process.env.FRONTEND_URL, credentials: true }));
app.use(express.json());
app.use(cookieParser());

app.get('/api/health', async (_req, res) => {
  try { await db.query('SELECT 1'); res.json({ status: 'ok', database: 'connected' }); }
  catch (err) { console.error(err); res.status(500).json({ status: 'error', database: 'unreachable' }); }
});
app.use('/api/auth', auth);
app.post('/api/auth/activate', ...resetIfToken);
app.post('/api/auth/activate', ...activate);
app.use('/api', supplierApi);
app.use('/api', api);
app.post('/api/onboarding/company', ...registerCompany);

app.post('/api/auth/forgot-password', ...forgot);
const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ message: 'Something went wrong.' });
};
app.use(onError);

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => console.log(`API running on http://localhost:${port}`));




