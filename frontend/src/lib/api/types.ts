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

export interface Account {
  id: string;
  name: string;
  is_default: boolean;
  opening_balance: string;
  balance: string;
}

export interface BalanceHistoryPoint {
  period: string;
  balance: string;
}

export interface AccountBalanceHistory {
  account_id: string;
  currency: string;
  opening_balance: string;
  balance: string;
  date_from: string | null;
  date_to: string | null;
  by_period: BalanceHistoryPoint[];
}

export type MovementType = "income" | "expense" | "transfer";

export interface Movement {
  id: string;
  type: MovementType;
  category_id: string | null;
  account_id: string;
  transfer_account_id: string | null;
  description: string | null;
  amount: string;
  currency: string;
  occurred_at: string;
  created_at: string;
}

// Fields the movements form sends; the amount stays an exact decimal string.
export interface MovementInput {
  type: MovementType;
  category_id: string | null;
  account_id: string;
  transfer_account_id: string | null;
  amount: string;
  occurred_at: string;
  description: string | null;
}

export interface MovementCategorySummary {
  category_id: string;
  category_name: string;
  type: MovementType;
  total: string;
}

export interface MovementPeriodSummary {
  period: string;
  income: string;
  expense: string;
  balance: string;
}

export interface MovementSummary {
  currency: string;
  date_from: string | null;
  date_to: string | null;
  total_income: string;
  total_expense: string;
  balance: string;
  by_category: MovementCategorySummary[];
  by_period: MovementPeriodSummary[];
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
}
