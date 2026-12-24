import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ActionCard,
  ChatComposer,
  ChatMessage,
  ChatThinking,
  ChatWelcome,
} from "./chat";

afterEach(cleanup);

const action = {
  type: "expense" as const,
  amount: "45.500,00 COP",
  details: [["Categoría", "Comida"]] as [string, string][],
  expiresAt: "10:42",
  onDiscard: vi.fn(),
};

describe("chat", () => {
  it("renders the reply's Markdown, including tables", () => {
    const text = [
      "# Resumen",
      "**Total** ~5 y ~6",
      "- Comida",
      "",
      "| Cuenta | Saldo |",
      "| --- | --- |",
      "| Efectivo | 45.500,00 |",
    ].join("\n");
    const { container } = render(<ChatMessage role="assistant" text={text} />);

    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Resumen");
    expect(container.querySelector("strong")).toHaveTextContent("Total");
    expect(screen.getByRole("listitem")).toHaveTextContent("Comida");
    expect(screen.getByRole("cell", { name: "45.500,00" })).toBeInTheDocument();
    expect(container.querySelector("del")).toBeNull();
  });

  it("never turns model output into HTML, links or images", () => {
    const text = [
      '<img src="x" onerror="alert(1)"><script>alert(1)</script>',
      "![a](https://evil.test/?d=1) [ver](javascript:alert(1)) https://evil.test",
    ].join("\n\n");
    const { container } = render(<ChatMessage role="assistant" text={text} />);

    expect(container.querySelector("img, script, a")).toBeNull();
    expect(container).toHaveTextContent("ver https://evil.test");
  });

  it("shows the person's message exactly as typed", () => {
    render(<ChatMessage role="user" text="**hola**" />);
    expect(screen.getByText("**hola**")).toBeInTheDocument();
  });

  it("announces that the assistant is thinking", () => {
    render(<ChatThinking />);
    expect(screen.getByRole("status")).toHaveTextContent("Pensando…");
  });

  it("hands the chosen suggestion to the screen", () => {
    const onSelect = vi.fn();
    render(<ChatWelcome onSelect={onSelect} />);
    fireEvent.click(
      screen.getByRole("button", { name: "¿Cómo van mis presupuestos?" }),
    );
    expect(onSelect).toHaveBeenCalledWith("¿Cómo van mis presupuestos?");
  });

  it("blocks sending while a turn is pending but keeps the draft editable", () => {
    render(<ChatComposer onSubmit={vi.fn()} pending />);
    expect(screen.getByRole("button", { name: "Enviar" })).toBeDisabled();
    expect(
      screen.getByRole("textbox", { name: "Mensaje para el asistente" }),
    ).toBeEnabled();
  });
});

describe("ActionCard", () => {
  it("confirms or discards only while the proposal is open", () => {
    const onConfirm = vi.fn();
    const { rerender } = render(
      <ActionCard {...action} onConfirm={onConfirm} status="pending" />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(screen.getByRole("status")).toHaveTextContent("Vence a las 10:42");

    rerender(
      <ActionCard {...action} onConfirm={onConfirm} status="confirming" />,
    );
    for (const button of screen.getAllByRole("button")) {
      expect(button).toBeDisabled();
    }

    for (const status of ["confirmed", "expired"] as const) {
      rerender(
        <ActionCard {...action} onConfirm={onConfirm} status={status} />,
      );
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    }
  });

  it("offers a retry only when the error can be retried", () => {
    const { rerender } = render(
      <ActionCard
        {...action}
        error="Sin respuesta."
        onConfirm={vi.fn()}
        status="error"
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Sin respuesta.");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeEnabled();

    rerender(<ActionCard {...action} error="Ya no existe." status="error" />);
    expect(
      screen.queryByRole("button", { name: "Reintentar" }),
    ).not.toBeInTheDocument();
  });
});
