jest.mock('../auth/jwt-auth.guard', () => ({
  JwtAuthGuard: class JwtAuthGuard {},
}));
jest.mock('../auth/roles.guard', () => ({
  RolesGuard: class RolesGuard {},
}));
jest.mock('./attendance.service', () => ({
  AttendanceService: class AttendanceService {},
}));

import { BadRequestException } from '@nestjs/common';
import { AttendanceController } from './attendance.controller';
import type { AttendanceService } from './attendance.service';

describe('AttendanceController', () => {
  const service = {
    sync: jest.fn(),
  } as unknown as AttendanceService;
  const controller = new AttendanceController(service);

  it('rejects a sync batch above 50 items', () => {
    const items = Array.from({ length: 51 }, (_, index) => ({
      clientId: `client-${index}`,
      sessionId: 'session',
      token: 'token',
      deviceId: 'device',
    }));

    expect(() =>
      controller.sync({ items }, {
        user: {
          id: 'student',
          matricNo: 'GO/00001/CSC',
          email: 'student@example.com',
          fullName: 'Student',
          role: 'student',
        },
        headers: {},
        ip: '127.0.0.1',
      } as never),
    ).toThrow(BadRequestException);
  });

  it('passes each batch item to the service independently', async () => {
    const sync = jest.fn().mockResolvedValue({
      results: [
        { clientId: 'one', status: 'accepted', duplicate: false },
        {
          clientId: 'two',
          status: 'rejected',
          reason: 'INVALID_TOKEN',
        },
      ],
    });
    const independentService = { sync } as unknown as AttendanceService;
    const independentController = new AttendanceController(independentService);
    const items = [
      {
        clientId: 'one',
        sessionId: 'session',
        token: 'valid-token',
        deviceId: 'device',
      },
      {
        clientId: 'two',
        sessionId: 'session',
        token: 'bad-token',
        deviceId: 'device',
      },
    ];

    const response = await independentController.sync({ items }, {
      user: {
        id: 'student',
        matricNo: 'GO/00001/CSC',
        email: 'student@example.com',
        fullName: 'Student',
        role: 'student',
      },
      headers: {},
      ip: '127.0.0.1',
    } as never);

    expect(response.results).toHaveLength(2);
    expect(sync).toHaveBeenCalledWith(items, expect.any(Object), '127.0.0.1');
  });
});
