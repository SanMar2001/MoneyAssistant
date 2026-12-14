// ADR-0004: mutating same-origin handlers reject missing/mismatched Origin.
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) {
    return false;
  }
  return origin === new URL(request.url).origin;
}
