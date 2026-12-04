import { Store } from '../models/store.model';

export enum UserRoleCode {
  SUPERADMIN = 'SuperAdmin',
  ADMIN = 'Administrator',
  MANAGER = 'Manager',
  RECEPTIONIST = 'Receptionist',
  HEADSEWING = 'HeadSewing',
  SEAMSTRESS = 'Seamstress'
}

export interface UserRole {
  id: string;
  name: string;
  code: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  password?: string;
  fingerprintSamples?: string[];
  hasFingerprintEnrolled?: boolean;
  role: UserRole;
  store: Store | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthToken {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthResponse {
  user: User;
  token: AuthToken;
}
