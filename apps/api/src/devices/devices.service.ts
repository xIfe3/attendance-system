import { BadRequestException, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { Device } from '@app/shared';
import { db } from '../database/client';
import { devices } from '../database/schema';

@Injectable()
export class DevicesService {
  async register(fingerprint: string, userId: string): Promise<Device> {
    if (!fingerprint) {
      throw new BadRequestException('Device fingerprint is required');
    }

    const [existing] = await db
      .select()
      .from(devices)
      .where(
        and(eq(devices.userId, userId), eq(devices.fingerprint, fingerprint)),
      )
      .limit(1);
    if (existing) {
      return this.map(existing);
    }

    const [approvedDevice] = await db
      .select({ id: devices.id })
      .from(devices)
      .where(eq(devices.userId, userId))
      .limit(1);

    const [device] = await db
      .insert(devices)
      .values({
        userId,
        fingerprint,
        approved: approvedDevice === undefined,
      })
      .onConflictDoNothing()
      .returning();
    if (!device) {
      throw new BadRequestException('Device could not be registered');
    }
    return this.map(device);
  }

  private map(device: typeof devices.$inferSelect): Device {
    return {
      id: device.id,
      userId: device.userId,
      fingerprint: device.fingerprint,
      approved: device.approved ?? false,
      createdAt: (device.createdAt ?? new Date()).toISOString(),
    };
  }
}
