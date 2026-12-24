import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/lib/i18n/client";

import { AssistantChat } from "./assistant-chat";

const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const fetchMock = vi.fn();

const accounts = [
  {
    id: "acc-1",
    name: "Efectivo",
    is_default: true,
    opening_balance: "0.00",
    balance: "0.00",
  },
];
const categories = [{ id: "cat-1", name: "Comida" }];

const pending = {
  id: "act-1",
  action: "create_movement",
  arguments: {
    type: "expense",
    amount: "1555455.00",
    category_id: "cat-1",
    account_id: "acc-1",
    occurred_at: "2026-12-23",
    description: "Almuerzo",
  },
  summary: "Registrar gasto (texto del backend)",
  expires_at: "2026-12-23T15:00:00Z",
};

const json = (body: unknown, status = 200) =>
  Response.json(body, { status });
const failure = (status: number, error: string) => json({ error }, status);
const confirmed = () => new Response(null, { status: 204 });

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  router.refresh.mockReset();
  router.replace.mockReset();
});

function renderChat(locale: "es" | "en" = "es") {
  return render(
    <LocaleProvider locale={locale}>
      <AssistantChat accounts={accounts} categories={categories} />
    </LocaleProvider>,
  );
}

const input = () => screen.getByRole("textbox");

function ask(text: string) {
  fireEvent.change(input(), { target: { value: text } });
  fireEvent.keyDown(input(), { key: "Enter" });
}

async function propose(action: unknown = pending) {
  fetchMock.mockResolvedValueOnce(
    json({ reply: "Confírmalo.", pending_action: action }),
  );
  ask("registra un gasto");
  await screen.findByText("Confírmalo.");
}

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("AssistantChat", () => {
  it("sends the history and shows the reply with its format", async () => {
    const { container } = renderChat();
    fetchMock.mockResolvedValueOnce(json({ reply: "<img src=x> **hola**" }));
    ask("hola");

    expect(
      await screen.findByText("hola", { selector: "strong" }),
    ).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("log")).toHaveTextContent("hola");
    expect(input()).toHaveValue("");
    expect(input()).toHaveFocus();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      messages: [{ role: "user", content: "hola" }],
    });
  });

  it("does not send on Shift+Enter or with a blank message", () => {
    renderChat();
    fireEvent.change(input(), { target: { value: "  " } });
    fireEvent.keyDown(input(), { key: "Enter" });
    fireEvent.change(input(), { target: { value: "una" } });
    fireEvent.keyDown(input(), { key: "Enter", shiftKey: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("puts a suggestion in the field without sending it", () => {
    renderChat();
    click("¿Cómo van mis presupuestos?");
    expect(input()).toHaveValue("¿Cómo van mis presupuestos?");
    expect(input()).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows everything that will be written and writes only on confirm", async () => {
    renderChat();
    await propose();

    const card = screen.getByRole("region", {
      name: "Propuesta: Gasto 1.555.455,00 COP",
    });
    for (const text of [
      "Comida",
      "Efectivo",
      "23 de diciembre de 2026",
      "Almuerzo",
    ]) {
      expect(card).toHaveTextContent(text);
    }
    expect(card).not.toHaveTextContent("texto del backend");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(confirmed());
    click("Confirmar");
    await screen.findByText("✓ Registrado en tus movimientos.");
    expect(fetchMock.mock.calls[1][0]).toBe(
      "/api/assistant/actions/act-1/confirm",
    );
    expect(document.getElementById("action-act-1")).toHaveFocus();
  });

  it("builds the summary in the chosen language", async () => {
    renderChat("en");
    await propose();
    const card = screen.getByRole("region", {
      name: "Proposal: Expense 1.555.455,00 COP",
    });
    expect(card).toHaveTextContent("Category");
    expect(card).toHaveTextContent("December 23, 2026");
  });

  it("discards without writing", async () => {
    renderChat();
    await propose();
    click("Descartar");
    expect(screen.queryByRole("region", { name: /Propuesta/ })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a lost connection", () => Promise.reject(new TypeError("offline"))],
    ["a timeout", async () => failure(504, "upstream_timeout")],
  ])("retries after %s and treats 409 as recorded", async (_, first) => {
    renderChat();
    await propose();

    fetchMock.mockImplementationOnce(first);
    click("Confirmar");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se sabe si se registró",
    );

    fetchMock.mockResolvedValueOnce(failure(409, "already_confirmed"));
    click("Reintentar");
    expect(await screen.findByText(/Ya estaba confirmado/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it.each([
    [404, "not_found", "Esta propuesta ya no existe"],
    [422, "invalid_request", "los datos ya no son válidos"],
  ])("explains a %i without offering a retry", async (status, code, text) => {
    renderChat();
    await propose();
    fetchMock.mockResolvedValueOnce(failure(status, code));
    click("Confirmar");
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("marks a 410 as expired", async () => {
    renderChat();
    await propose();
    fetchMock.mockResolvedValueOnce(failure(410, "expired"));
    click("Confirmar");
    expect(
      await screen.findByText(/Venció sin registrarse/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull();
  });

  it.each([
    [422, "invalid_request", "El servidor rechazó el mensaje", false],
    [502, "invalid_reply", "no se pudo interpretar", true],
    [503, "assistant_unavailable", "no está disponible", true],
    [504, "assistant_timeout", "tardó demasiado y no propuso nada", true],
  ])("explains a chat %i", async (status, code, text, retry) => {
    renderChat();
    fetchMock.mockResolvedValueOnce(failure(status, code));
    ask("hola");
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(
      screen.queryByRole("button", { name: "Reintentar" }) !== null,
    ).toBe(retry);
  });

  it("retries a failed turn with the same history", async () => {
    renderChat();
    fetchMock.mockResolvedValueOnce(failure(503, "assistant_unavailable"));
    ask("hola");
    await screen.findByRole("alert");

    fetchMock.mockResolvedValueOnce(json({ reply: "Listo." }));
    click("Reintentar");
    await screen.findByText("Listo.");
    expect(fetchMock.mock.calls[1][1].body).toBe(
      fetchMock.mock.calls[0][1].body,
    );
  });

  it.each([
    ["chat", () => ask("hola")],
    ["confirm", () => click("Confirmar")],
  ])("ends the session on a 401 from %s", async (step, run) => {
    renderChat();
    if (step === "confirm") {
      await propose();
    }
    fetchMock.mockResolvedValueOnce(failure(401, "unauthorized"));
    run();
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/api/session/expired"),
    );
  });

  it("shows an unresolved id and does not let it be confirmed", async () => {
    renderChat();
    await propose({
      ...pending,
      arguments: { ...pending.arguments, category_id: "cat-9" },
    });
    expect(
      screen.getByText("Categoría desconocida (cat-9)"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull();
    expect(screen.getByText(/No se puede confirmar/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Descartar" })).toBeEnabled();
  });

  it("shows the raw data of an unknown action without a confirm button", async () => {
    renderChat();
    await propose({
      ...pending,
      action: "delete_everything",
      arguments: { target: "all", nested: { a: 1 } },
    });
    const card = screen.getByRole("region", {
      name: "Propuesta: delete_everything",
    });
    expect(card).toHaveTextContent("target");
    expect(card).toHaveTextContent('{"a":1}');
    expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull();
  });
});
