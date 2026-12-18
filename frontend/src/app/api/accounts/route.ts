import { createAccount } from "@/lib/api/client";
import {
  accountErrorResponse,
  parseAccountCreate,
} from "@/lib/api/account-route";
import { isSameOrigin } from "@/lib/auth/origin";
import { getSessionToken } from "@/lib/auth/session";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return Response.json({ error: "forbidden_origin" }, { status: 403 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }

  const input = parseAccountCreate(payload);
  if (!input) {
    return Response.json({ error: "invalid_account" }, { status: 422 });
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const account =
      input.opening_balance !== undefined
        ? await createAccount(token, input.name, input.opening_balance)
        : await createAccount(token, input.name);
    return Response.json({ account }, { status: 201 });
  } catch (error) {
    return accountErrorResponse(error, "duplicate_account");
  }
}
