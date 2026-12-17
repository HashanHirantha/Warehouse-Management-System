import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { initRealtime } from './realtime/socket.js';

const app = createApp();
const server = http.createServer(app);
initRealtime(server);

server.listen(env.PORT, () => {
  console.log(`[Basilur WMS API] running on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});
