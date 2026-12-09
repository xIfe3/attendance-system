jest.mock('../database/client', () => ({
  db: {
    select: jest.fn(),
    update: jest.fn(),
    insert: jest.fn(),
  },
}));
jest.mock('@nestjs/jwt', () => ({
  JwtService: class JwtService {},
}));

import { ConflictException, ForbiddenException } from '@nestjs/common';
import { db } from '../database/client';
import { AuthService } from './auth.service';
import { hashPassword } from './password';

const mockedDb = db as unknown as {
  select: jest.Mock;
  update: jest.Mock;
  insert: jest.Mock;
};

function mockSelect(result: unknown[]) {
  const limit = jest.fn().mockResolvedValue(result);
  const where = jest.fn().mockReturnValue({ limit });
  const from = jest.fn().mockReturnValue({ where });
  mockedDb.select.mockReturnValue({ from });
}

function mockUpdate(result: unknown[]) {
  const returning = jest.fn().mockResolvedValue(result);
  const where = jest.fn().mockReturnValue({ returning });
  let updatedValues: Record<string, unknown> | undefined;
  const set = jest.fn((values: Record<string, unknown>) => {
    updatedValues = values;
    return { where };
  });
  mockedDb.update.mockReturnValue({ set });
  return { set, getUpdatedValues: () => updatedValues };
}

describe('AuthService', () => {
  const jwtService = { sign: jest.fn().mockReturnValue('access-token') };
  const service = new AuthService(jwtService as never);

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('claims a matching unclaimed roster entry as a pending student account', async () => {
    mockSelect([{ id: 'student-id', fullName: 'Adaeze Okafor' }]);
    const update = mockUpdate([{ id: 'student-id' }]);

    const result = await service.registerStudent({
      matricNo: ' go/00061/csc ',
      fullName: 'adaeze   okafor',
      password: 'a-long-demo-password',
    });

    expect(result.status).toBe('pending');
    expect(update.set).toHaveBeenCalledWith(
      expect.objectContaining({ accountStatus: 'pending' }),
    );
    expect(update.getUpdatedValues()?.passwordHash).not.toBe(
      'a-long-demo-password',
    );
  });

  it('does not claim a roster entry when the submitted name does not match', async () => {
    mockSelect([{ id: 'student-id', fullName: 'Adaeze Okafor' }]);

    await expect(
      service.registerStudent({
        matricNo: 'GO/00061/CSC',
        fullName: 'Someone Else',
        password: 'a-long-demo-password',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(mockedDb.update).not.toHaveBeenCalled();
  });

  it('does not issue tokens to a pending account with a correct password', async () => {
    mockSelect([
      {
        id: 'lecturer-id',
        matricNo: null,
        email: 'lecturer@gouni.edu.ng',
        fullName: 'Dr Ada Okafor',
        passwordHash: hashPassword('a-long-demo-password'),
        role: 'lecturer',
        accountStatus: 'pending',
      },
    ]);

    await expect(
      service.login({
        identifier: 'lecturer@gouni.edu.ng',
        password: 'a-long-demo-password',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(jwtService.sign).not.toHaveBeenCalled();
  });
});
