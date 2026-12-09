import type { UserRole } from '@app/shared';
import type { Request } from 'express';

export interface AuthenticatedUser {
  id: string;
  matricNo: string | null;
  email: string | null;
  fullName: string;
  role: UserRole;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}
