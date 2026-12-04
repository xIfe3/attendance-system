import type { FlagReason } from '@app/shared';

interface FlaggingContext {
  acceptedFromIpBeforeScan: number;
  acceptedSameWindowFromIpBeforeScan: number;
  scannedAt: Date;
  syncedAt: Date;
}

export function determineFlagReason({
  acceptedFromIpBeforeScan,
  acceptedSameWindowFromIpBeforeScan,
  scannedAt,
  syncedAt,
}: FlaggingContext): FlagReason | null {
  if (acceptedFromIpBeforeScan >= 5) {
    return 'MANY_FROM_ONE_IP';
  }
  if (acceptedSameWindowFromIpBeforeScan >= 10) {
    return 'TIGHT_CLUSTER';
  }
  if (syncedAt.getTime() - scannedAt.getTime() > 24 * 60 * 60 * 1000) {
    return 'LATE_SYNC';
  }
  return null;
}
