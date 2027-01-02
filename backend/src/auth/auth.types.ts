import type { Request } from 'express';

export type UserRole = 'PATIENT' | 'DOCTOR' | 'ADMIN';

export interface UserPreferences {
  language?: 'ar' | 'en';
  theme?: 'light' | 'dark';
  emailNotifications?: boolean;
}

export interface SafeUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  phone: string | null;
  birthDate: string | null;
  gender: 'MALE' | 'FEMALE' | null;
  isActive: boolean;
  preferences: UserPreferences | null;
  createdAt: string;
}

export interface JwtPayload {
  sub: number;
  role: UserRole;
  sid: number;
  tv: number;
}

export interface AuthRequest extends Request {
  user?: SafeUser;
  sessionId?: number;
}
