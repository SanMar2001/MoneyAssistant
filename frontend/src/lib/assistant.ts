import type { AssistantMessage } from "@/lib/api/types";

// Limits of POST /assistant/chat (backend/src/backend/schemas/assistant.py).
export const MAX_HISTORY_MESSAGES = 40;
export const MAX_MESSAGE_LENGTH = 4000;

/**
 * History to resend: the backend does not limit its own replies, so they are cut
 * here. A user message that never got an answer is left out.
 */
export function toHistory(turns: AssistantMessage[]): AssistantMessage[] {
  return turns
    .filter(
      (turn, index) =>
        turn.role !== "user" || turns[index + 1]?.role !== "user",
    )
    .slice(-MAX_HISTORY_MESSAGES)
    .map(({ content, role }) => ({
      role,
      // By code points, like the backend, so no character is split in half.
      content: Array.from(content).slice(0, MAX_MESSAGE_LENGTH).join(""),
    }));
}

export interface ProposedMovement {
  type: "income" | "expense";
  amount: string;
  categoryId: string;
  accountId: string;
  date: string;
  description: string | null;
}

const MOVEMENT_KEYS = [
  "type",
  "amount",
  "category_id",
  "account_id",
  "occurred_at",
  "description",
];

/**
 * Null when the proposal is not exactly what the screen knows how to show: the
 * person must see every value that would be written before approving it.
 */
export function parseProposedMovement(
  action: string,
  args: Record<string, unknown>,
): ProposedMovement | null {
  const { account_id, amount, category_id, occurred_at, type } = args;
  const description = args.description ?? null;
  if (
    action !== "create_movement" ||
    Object.keys(args).some((key) => !MOVEMENT_KEYS.includes(key)) ||
    (type !== "income" && type !== "expense") ||
    typeof amount !== "string" ||
    !/^\d+(\.\d{1,2})?$/.test(amount) ||
    typeof category_id !== "string" ||
    typeof account_id !== "string" ||
    typeof occurred_at !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(occurred_at) ||
    Number.isNaN(Date.parse(occurred_at)) ||
    (description !== null && typeof description !== "string")
  ) {
    return null;
  }
  return {
    type,
    amount,
    categoryId: category_id,
    accountId: account_id,
    date: occurred_at,
    description,
  };
}
