import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';

let sharedSocket: Socket | null = null;

function getSocket(): Socket {
  if (!sharedSocket) {
    sharedSocket = io('/', {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });
  }
  return sharedSocket;
}

export function useRealtime(
  events: string[],
  onEvent: (event: string, payload: unknown) => void,
  rooms?: { warehouseId?: string; sessionId?: string },
): { connected: boolean } {
  const [connected, setConnected] = useState<boolean>(() => getSocket().connected);

  useEffect(() => {
    const socket = getSocket();

    const handleConnect = () => {
      setConnected(true);
      if (rooms?.warehouseId) socket.emit('join:warehouse', rooms.warehouseId);
      if (rooms?.sessionId) socket.emit('join:session', rooms.sessionId);
    };
    const handleDisconnect = () => setConnected(false);

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    if (socket.connected) handleConnect();

    const handlers = events.map((evt) => {
      const fn = (payload: unknown) => onEvent(evt, payload);
      socket.on(evt, fn);
      return { evt, fn };
    });

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      for (const h of handlers) socket.off(h.evt, h.fn);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rooms?.warehouseId, rooms?.sessionId, events.join('|')]);

  return { connected };
}
