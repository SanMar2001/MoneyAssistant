import { cleanup, fireEvent, render, screen, waitFor } from "@/test/english";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PasswordForm } from "./password-form";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const fetchMock = vi.fn();

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);

function submit(current: string, next: string, confirmation = next) {
  for (const [label, value] of [
    ["Current password", current],
    ["New password", next],
    ["Confirm the new password", confirmation],
  ]) {
    fireEvent.change(field(label), { target: { value } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Change password" }));
}

describe("PasswordForm", () => {
  beforeEach(() => {
    router.replace.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    render(<PasswordForm />);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it.each([
    ["", "new-pass-2", "new-pass-2", "Current password", "Enter your current"],
    ["old", "short", "short", "New password", "Use 8 to 128 characters"],
    ["old", " ".repeat(8), " ".repeat(8), "New password", "Use 8 to 128"],
    ["old", "x".repeat(129), "x".repeat(129), "New password", "Use 8 to 128"],
    // Eight UTF-16 units but only four characters, as the backend counts them.
    ["old", "😀😀😀😀", "😀😀😀😀", "New password", "Use 8 to 128"],
    ["old", "new-pass-2", "new-pass-3", "Confirm the new password", "do not match"],
  ])(
    "validates %j / %j / %j without calling the server",
    (current, next, confirmation, label, message) => {
      submit(current, next, confirmation);

      expect(screen.getByRole("alert")).toHaveTextContent(message);
      expect(field(label)).toBeInvalid();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("changes the password, announces it and clears the fields", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true }));
    submit("old-pass-1", "new-pass-2");

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Password updated. Your other sessions were closed.",
    );
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      "/api/password",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          current_password: "old-pass-1",
          new_password: "new-pass-2",
        }),
      }),
    );
    expect(field("Current password")).toHaveValue("");
    expect(field("New password")).toHaveValue("");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("shows a wrong current password without leaving the session", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "wrong_current_password" }, { status: 400 }),
    );
    submit("wrong", "new-pass-2");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The current password is not correct.",
    );
    expect(field("Current password")).toBeInvalid();
    expect(field("New password")).toHaveValue("new-pass-2");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it.each([
    [403, "forbidden_origin", "blocked for security reasons"],
    [502, "password_request_failed", "Could not change the password"],
    [504, "upstream_timeout", "took too long"],
  ])("shows a distinct message on %i %s", async (status, error, message) => {
    fetchMock.mockResolvedValue(Response.json({ error }, { status }));
    submit("old-pass-1", "new-pass-2");

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("ends an expired session on 401", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "unauthorized" }, { status: 401 }),
    );
    submit("old-pass-1", "new-pass-2");

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/api/session/expired"),
    );
  });
});
