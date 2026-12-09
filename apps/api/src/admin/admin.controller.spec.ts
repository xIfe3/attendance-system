jest.mock('../auth/jwt-auth.guard', () => ({
  JwtAuthGuard: class JwtAuthGuard {},
}));
jest.mock('../auth/roles.guard', () => ({
  RolesGuard: class RolesGuard {},
}));
jest.mock('./admin.service', () => ({
  AdminService: class AdminService {},
}));

import { BadRequestException } from '@nestjs/common';
import { AdminController } from './admin.controller';
import type { AdminService } from './admin.service';

describe('AdminController', () => {
  const decideRegistration = jest.fn();
  const service = {
    importStudentRoster: jest.fn(),
    decideRegistration,
  } as unknown as AdminService;
  const controller = new AdminController(service);

  it('requires a roster CSV upload', () => {
    expect(() =>
      controller.importStudentRoster(undefined, {
        user: { id: 'admin' },
      } as never),
    ).toThrow(BadRequestException);
  });

  it('validates registration IDs before deciding a request', () => {
    expect(() =>
      controller.approveRegistration('not-a-uuid', {
        user: { id: 'admin' },
      } as never),
    ).toThrow(BadRequestException);
    expect(decideRegistration).not.toHaveBeenCalled();
  });
});
