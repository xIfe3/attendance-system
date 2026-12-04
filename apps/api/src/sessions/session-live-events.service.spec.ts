import { SessionLiveEvents } from './session-live-events.service';

describe('SessionLiveEvents', () => {
  it('publishes events to subscribers for the matching session', () => {
    const liveEvents = new SessionLiveEvents();
    const firstListener = jest.fn();
    const otherSessionListener = jest.fn();
    liveEvents.subscribe('session-one', firstListener);
    liveEvents.subscribe('session-two', otherSessionListener);

    liveEvents.publish('session-one', {
      event: 'count',
      data: { count: 1, flagged: 0 },
    });

    expect(firstListener).toHaveBeenCalledWith({
      event: 'count',
      data: { count: 1, flagged: 0 },
    });
    expect(otherSessionListener).not.toHaveBeenCalled();
  });

  it('stops publishing after a subscriber disconnects', () => {
    const liveEvents = new SessionLiveEvents();
    const listener = jest.fn();
    const unsubscribe = liveEvents.subscribe('session-one', listener);

    unsubscribe();
    liveEvents.publish('session-one', {
      event: 'closed',
      data: {},
    });

    expect(listener).not.toHaveBeenCalled();
  });
});
