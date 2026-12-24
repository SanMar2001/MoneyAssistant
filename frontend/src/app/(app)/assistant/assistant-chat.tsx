"use client";

import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";

import { Button } from "@/components/button";
import {
  ActionCard,
  ChatComposer,
  ChatMessage,
  ChatThinking,
  ChatThread,
  ChatWelcome,
  type ActionStatus,
} from "@/components/chat";
import { callApi } from "@/lib/api/browser";
import type {
  Account,
  AssistantChatResponse,
  AssistantMessage,
  Category,
} from "@/lib/api/types";
import { parseProposedMovement, toHistory } from "@/lib/assistant";
import { formatDate, formatTime } from "@/lib/dates";
import { formatAmount } from "@/lib/format";
import { errorText, type Messages } from "@/lib/i18n";
import { useLocale, useMessages } from "@/lib/i18n/client";

type Proposal = NonNullable<AssistantChatResponse["pending_action"]>;

interface ActionState {
  proposal: Proposal;
  status: ActionStatus;
  error?: keyof Messages["chat"]["actionErrors"];
  alreadyConfirmed?: boolean;
}

type Turn = AssistantMessage & { action?: ActionState };

interface AssistantChatProps {
  accounts: Account[];
  categories: Category[];
}

// The conversation lives only in this component (ADR-0010 has no persistence).
export function AssistantChat({ accounts, categories }: AssistantChatProps) {
  const router = useRouter();
  const { chat: t, common } = useMessages();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  // Error code of the last turn; the text is chosen when rendering.
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (turns.length > 0) {
      endRef.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [turns.length, sending, error]);

  async function send(next: Turn[]) {
    setTurns(next);
    setError(null);
    setSending(true);
    const result = await callApi("/api/assistant/chat", "POST", {
      messages: toHistory(next),
    });
    setSending(false);
    if (!result.ok) {
      if (result.status === 401) {
        router.replace("/api/session/expired");
        return;
      }
      setError(result.code || "fallback");
      return;
    }
    const data = result.data as AssistantChatResponse | undefined;
    if (!data?.reply) {
      setError("fallback");
      return;
    }
    const proposal = data.pending_action;
    setTurns((current) => [
      ...current,
      {
        role: "assistant",
        content: data.reply,
        action: proposal && { proposal, status: "pending" },
      },
    ]);
    if (proposal) {
      // Reload the names in case the category or account is newer than the page.
      router.refresh();
    }
  }

  function handleSubmit(event?: { preventDefault(): void }) {
    event?.preventDefault();
    const content = draft.trim();
    if (sending || !content) {
      return;
    }
    setDraft("");
    inputRef.current?.focus();
    void send([...turns, { role: "user", content }]);
  }

  function updateAction(id: string, change: Partial<ActionState> | null) {
    setTurns((current) =>
      current.map((turn) =>
        turn.action?.proposal.id === id
          ? { ...turn, action: change ? { ...turn.action, ...change } : undefined }
          : turn,
      ),
    );
  }

  async function confirm(id: string) {
    updateAction(id, { status: "confirming", error: undefined });
    const result = await callApi(
      `/api/assistant/actions/${encodeURIComponent(id)}/confirm`,
      "POST",
    );
    if (!result.ok && result.status === 401) {
      router.replace("/api/session/expired");
      return;
    }
    // 409: an earlier attempt did record it, so it is not a failure.
    if (result.ok || result.status === 409) {
      updateAction(id, {
        status: "confirmed",
        alreadyConfirmed: !result.ok,
      });
      router.refresh();
    } else if (result.status === 410) {
      updateAction(id, { status: "expired" });
    } else {
      updateAction(id, {
        status: "error",
        error:
          result.status === 404
            ? "not_found"
            : result.status === 422
              ? "invalid_action"
              : result.code === "forbidden"
                ? "forbidden"
                : "uncertain",
      });
    }
    // The pressed button is gone or was disabled: keep the focus on the card.
    document.getElementById(`action-${id}`)?.focus();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {/* Only the messages scroll; focusable so the keyboard can scroll them. */}
      <div
        className="relative -mx-2 flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-2 py-1 [scrollbar-width:thin]"
        tabIndex={0}
      >
        {turns.length === 0 ? (
          <ChatWelcome
            onSelect={(suggestion) => {
              setDraft(suggestion);
              inputRef.current?.focus();
            }}
          />
        ) : null}
        <ChatThread>
          {turns.map((turn, index) => (
            <Fragment key={index}>
              <ChatMessage role={turn.role} text={turn.content} />
              {turn.action ? (
                <ProposalCard
                  accounts={accounts}
                  action={turn.action}
                  categories={categories}
                  onConfirm={() => void confirm(turn.action!.proposal.id)}
                  onDiscard={() => {
                    updateAction(turn.action!.proposal.id, null);
                    inputRef.current?.focus();
                  }}
                />
              ) : null}
            </Fragment>
          ))}
        </ChatThread>
        {sending ? <ChatThinking /> : null}
        {error ? (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm font-medium text-danger" role="alert">
              {errorText({ ...common.errors, ...t.errors }, error)}
            </p>
            {error !== "invalid_request" && error !== "forbidden" ? (
              <Button onClick={() => void send(turns)} variant="secondary">
                {t.retry}
              </Button>
            ) : null}
          </div>
        ) : null}
        <div ref={endRef} />
      </div>
      <ChatComposer
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing
          ) {
            handleSubmit(event);
          }
        }}
        onSubmit={handleSubmit}
        pending={sending}
        ref={inputRef}
        value={draft}
      />
    </div>
  );
}

// The summary is built here, in the chosen language, from the values that will
// be written; the backend's Spanish summary is not shown.
function ProposalCard({
  accounts,
  action,
  categories,
  onConfirm,
  onDiscard,
}: AssistantChatProps & {
  action: ActionState;
  onConfirm: () => void;
  onDiscard: () => void;
}) {
  const locale = useLocale();
  const { chat: t, common, movements } = useMessages();
  const { proposal, status } = action;
  const movement = parseProposedMovement(proposal.action, proposal.arguments);
  const account = accounts.find((item) => item.id === movement?.accountId);
  const category = categories.find((item) => item.id === movement?.categoryId);
  const named = Boolean(movement && account && category);
  // A retry repeats what was already approved, so it stays available.
  const canConfirm =
    status === "error" ? action.error === "uncertain" : named;

  const details: [string, string][] = movement
    ? [
        [
          common.category,
          category?.name ??
            `${common.unknownCategory} (${movement.categoryId})`,
        ],
        [
          common.account,
          account?.name ?? `${common.unknownAccount} (${movement.accountId})`,
        ],
        [movements.date, formatDate(movement.date, locale)],
        [t.descriptionLabel, movement.description ?? t.noDescription],
      ]
    : Object.entries(proposal.arguments).map(([key, value]) => [
        key,
        typeof value === "string" ? value : JSON.stringify(value),
      ]);

  return (
    <ActionCard
      id={`action-${proposal.id}`}
      alreadyConfirmed={action.alreadyConfirmed}
      amount={movement && `${formatAmount(movement.amount)} COP`}
      details={details}
      error={action.error && t.actionErrors[action.error]}
      expiresAt={formatTime(proposal.expires_at, locale)}
      name={movement ? undefined : proposal.action}
      onConfirm={canConfirm ? onConfirm : undefined}
      onDiscard={onDiscard}
      status={status}
      type={movement?.type}
      warning={
        named || status !== "pending"
          ? undefined
          : movement
            ? t.unresolvedNames
            : t.unknownAction
      }
    />
  );
}
