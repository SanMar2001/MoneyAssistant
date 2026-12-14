// Contracts mirrored from backend/src/backend/schemas.
export type UserRole = "admin" | "user";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  active: boolean;
}

export interface ApiResponse<T> {
  status: number;
  body: T;
}

export interface Category {
  id: string;
  name: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
}
