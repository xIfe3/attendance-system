import { determineFlagReason } from './flag-reason';

const scannedAt = new Date('2026-12-01T10:00:00.000Z');
const syncedAt = new Date('2026-12-01T10:00:01.000Z');

describe('determineFlagReason', () => {
  it('flags the sixth accepted scan from one IP', () => {
    expect(
      determineFlagReason({
        acceptedFromIpBeforeScan: 5,
        acceptedSameWindowFromIpBeforeScan: 0,
        scannedAt,
        syncedAt,
      }),
    ).toBe('MANY_FROM_ONE_IP');
  });

  it('flags the eleventh accepted scan in the same window and IP cluster', () => {
    expect(
      determineFlagReason({
        acceptedFromIpBeforeScan: 0,
        acceptedSameWindowFromIpBeforeScan: 10,
        scannedAt,
        syncedAt,
      }),
    ).toBe('TIGHT_CLUSTER');
  });

  it('flags syncs more than 24 hours after the token window', () => {
    expect(
      determineFlagReason({
        acceptedFromIpBeforeScan: 0,
        acceptedSameWindowFromIpBeforeScan: 0,
        scannedAt,
        syncedAt: new Date(scannedAt.getTime() + 24 * 60 * 60 * 1000 + 1),
      }),
    ).toBe('LATE_SYNC');
  });

  it('does not flag the exact thresholds or syncs within 24 hours', () => {
    expect(
      determineFlagReason({
        acceptedFromIpBeforeScan: 4,
        acceptedSameWindowFromIpBeforeScan: 9,
        scannedAt,
        syncedAt: new Date(scannedAt.getTime() + 24 * 60 * 60 * 1000),
      }),
    ).toBeNull();
  });
});
