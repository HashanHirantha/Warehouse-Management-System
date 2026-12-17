import type { CreateCountEntryInput } from '@basilur/shared';
import { apiRequest } from './api';

const OUTBOX_KEY = 'basilur_wms_offline_outbox';

export interface QueuedCountEntry {
  sessionId: string;
  payload: CreateCountEntryInput;
  queuedAt: string;
}

export function getOfflineQueue(): QueuedCountEntry[] {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    return raw ? (JSON.parse(raw) as QueuedCountEntry[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineEntry(item: QueuedCountEntry): QueuedCountEntry[] {
  const queue = getOfflineQueue();
  if (!queue.some((q) => q.payload.clientUuid === item.payload.clientUuid)) {
    queue.push(item);
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(queue));
  }
  return queue;
}

export async function flushOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  const queue = getOfflineQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  const remaining: QueuedCountEntry[] = [];
  let synced = 0;

  for (const item of queue) {
    try {
      await apiRequest(`/count-sessions/${item.sessionId}/entries`, {
        method: 'POST',
        body: JSON.stringify(item.payload),
      });
      synced++;
    } catch {
      remaining.push(item);
    }
  }

  localStorage.setItem(OUTBOX_KEY, JSON.stringify(remaining));
  return { synced, remaining: remaining.length };
}
