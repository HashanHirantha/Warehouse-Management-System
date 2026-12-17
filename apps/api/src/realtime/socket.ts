import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { env } from '../config/env.js';

let ioInstance: SocketIOServer | null = null;

export function initRealtime(httpServer: HttpServer): SocketIOServer {
  ioInstance = new SocketIOServer(httpServer, {
    path: '/socket.io',
    cors: {
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(','),
      credentials: true,
    },
  });

  ioInstance.on('connection', (socket) => {
    socket.on('join:warehouse', (warehouseId: string) => {
      if (warehouseId) socket.join(`warehouse:${warehouseId}`);
    });
    socket.on('join:session', (sessionId: string) => {
      if (sessionId) socket.join(`session:${sessionId}`);
    });
  });

  return ioInstance;
}

export function emitRealtime(event: string, payload: unknown, room?: string): void {
  if (!ioInstance) return;
  if (room) {
    ioInstance.to(room).emit(event, payload);
  }
  // Always also broadcast globally so dashboards stay synced across tabs
  ioInstance.emit(event, payload);
}
