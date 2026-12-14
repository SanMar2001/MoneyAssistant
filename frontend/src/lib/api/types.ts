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

export type MovementType = "income" | "expense";

export interface Movement {
  id: string;
  type: MovementType;
  category_id: string;
  description: string | null;
  amount: string;
  currency: string;
  occurred_at: string;
  created_at: string;
}

// Fields the movements form sends; the amount stays an exact decimal string.
export interface MovementInput {
  type: MovementType;
  category_id: string;
  amount: string;
  occurred_at: string;
  description: string | null;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
}
