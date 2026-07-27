// Vercel entry point. Every route is rewritten here by vercel.json.

import { handle } from 'hono/vercel';
import app from '../src/app.js';

export const config = { runtime: 'nodejs' };

export default handle(app);
