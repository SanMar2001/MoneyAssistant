// Same-origin calls from Client Components (ADR-0004). Never talks to FastAPI.
export type ApiResult =
  | { ok: true; data?: unknown }
  | { ok: false; status: number; code: string };

export async function callApi(
  url: string,
  method: string,
  body?: unknown,
): Promise<ApiResult> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, code: "network" };
  }

  if (response.ok) {
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      data = undefined;
    }
    return { ok: true, data };
  }

  let code = "";
  try {
    const payload = (await response.json()) as { error?: unknown };
    code = typeof payload.error === "string" ? payload.error : "";
  } catch {
    code = "";
  }

  return { ok: false, status: response.status, code };
}
