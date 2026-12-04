import { Injectable } from '@nestjs/common';
import type { LiveCountEvent, LiveScanEvent } from '@app/shared';

export type SessionLiveEvent =
  | { event: 'count'; data: LiveCountEvent }
  | { event: 'scan'; data: LiveScanEvent }
  | { event: 'closed'; data: Record<string, never> };

type Listener = (event: SessionLiveEvent) => void;

@Injectable()
export class SessionLiveEvents {
  private readonly listeners = new Map<string, Set<Listener>>();

  subscribe(sessionId: string, listener: Listener): () => void {
    let sessionListeners = this.listeners.get(sessionId);
    if (!sessionListeners) {
      sessionListeners = new Set();
      this.listeners.set(sessionId, sessionListeners);
    }
    sessionListeners.add(listener);

    return () => {
      sessionListeners?.delete(listener);
      if (sessionListeners?.size === 0) {
        this.listeners.delete(sessionId);
      }
    };
  }

  publish(sessionId: string, event: SessionLiveEvent): void {
    this.listeners.get(sessionId)?.forEach((listener) => listener(event));
  }
}
