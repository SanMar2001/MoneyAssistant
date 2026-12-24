// Mirrors the backend rules for new passwords (UX only; the backend stays the
// authority). Counts characters, not UTF-16 units, as the backend does.
export function isValidNewPassword(value: string): boolean {
  const { length } = [...value];
  return length >= 8 && length <= 128 && value.trim() !== "";
}
