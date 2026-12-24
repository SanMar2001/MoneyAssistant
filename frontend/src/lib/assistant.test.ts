import { describe, expect, it } from "vitest";

import type { AssistantMessage } from "@/lib/api/types";

import { parseProposedMovement, toHistory } from "./assistant";

const turns = (count: number): AssistantMessage[] =>
  Array.from({ length: count }, (_, index) => ({
    role: index % 2 === 0 ? "user" : "assistant",
    content: `m${index}`,
  }));

describe("toHistory", () => {
  it("keeps the last 40 messages, ending with the user's", () => {
    const history = toHistory(turns(43));
    expect(history).toHaveLength(40);
    expect(history[0].content).toBe("m3");
    expect(history.at(-1)).toEqual({ role: "user", content: "m42" });
  });

  it("cuts long replies at 4000 characters without splitting one", () => {
    const [reply] = toHistory([
      { role: "assistant", content: `${"a".repeat(3999)}😀tail` },
    ]);
    expect(Array.from(reply.content)).toHaveLength(4000);
    expect(reply.content.endsWith("😀")).toBe(true);
  });

  it("leaves out user messages that never got an answer", () => {
    expect(
      toHistory([
        { role: "user", content: "failed" },
        { role: "user", content: "again" },
      ]),
    ).toEqual([{ role: "user", content: "again" }]);
  });
});

describe("parseProposedMovement", () => {
  const args = {
    type: "expense",
    amount: "20000.00",
    category_id: "c",
    account_id: "a",
    occurred_at: "2026-12-23",
    description: null,
  };

  it("reads a complete proposal", () => {
    expect(parseProposedMovement("create_movement", args)).toMatchObject({
      type: "expense",
      amount: "20000.00",
      date: "2026-12-23",
      description: null,
    });
  });

  it.each([
    ["delete_movement", args],
    ["create_movement", { ...args, extra: "x" }],
    ["create_movement", { ...args, type: "transfer" }],
    ["create_movement", { ...args, amount: 20000 }],
    ["create_movement", { ...args, occurred_at: "2026-13-40" }],
    ["create_movement", { ...args, account_id: undefined }],
  ])("refuses what it cannot show in full (%s)", (action, value) => {
    expect(parseProposedMovement(action, value)).toBeNull();
  });
});
