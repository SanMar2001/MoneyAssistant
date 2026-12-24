"use client";

import { Fragment, type ComponentProps, type ReactNode } from "react";

import type { MovementType } from "@/lib/api/types";
import { useMessages } from "@/lib/i18n/client";

import { Button } from "./button";
import { AssistantDiagram, Mark } from "./line-art";
import { Markdown } from "./markdown";
import { Money, MovementIcon } from "./money";

// Presentational pieces for the assistant screen (F6, ADR-0012). State, API
// calls and error mapping belong to the screen that renders them.

export function ChatThread({ children }: { children: ReactNode }) {
  const t = useMessages().chat;
  return (
    <div
      aria-label={t.conversation}
      className="flex flex-col gap-8"
      role="log"
    >
      {children}
    </div>
  );
}

// The person's text stays as typed; the reply is Markdown (see ./markdown).
export function ChatMessage({
  role,
  text,
}: {
  role: "user" | "assistant";
  text: string;
}) {
  const t = useMessages().chat;
  if (role === "user") {
    return (
      <div className="max-w-[85%] animate-rise self-end bg-ink px-4 py-3 text-canvas sm:max-w-[65%]">
        <span className="sr-only">{t.you} </span>
        <p className="whitespace-pre-wrap wrap-anywhere">{text}</p>
      </div>
    );
  }
  return (
    <div className="grid animate-rise grid-cols-[auto_minmax(0,1fr)] gap-x-3 sm:gap-x-6">
      <Mark className="mt-0.5 size-6" />
      <div className="max-w-prose text-lg leading-relaxed tracking-tight">
        <span className="sr-only">{t.assistant} </span>
        <Markdown text={text} />
      </div>
    </div>
  );
}

export function ChatThinking() {
  const t = useMessages().chat;
  return (
    <div
      className="flex items-center gap-3 text-lg tracking-tight sm:gap-6"
      role="status"
    >
      <Mark thinking />
      <p>
        {t.thinking}{" "}
        <span className="text-muted">{t.thinkingNote}</span>
      </p>
    </div>
  );
}

export type ActionStatus =
  | "pending"
  | "confirming"
  | "confirmed"
  | "expired"
  | "error";

interface ActionCardProps {
  /** Lets the screen move the focus back to the card. */
  id?: string;
  status: ActionStatus;
  /** Omit type and amount, and pass `name`, for an action the app does not know. */
  type?: MovementType;
  /** Already formatted with lib/format. */
  amount?: string | null;
  name?: string;
  /** Label and value of everything else that would be written. */
  details: [string, string][];
  /** Local time, for example "10:42 a. m.". */
  expiresAt: string;
  /** Why it cannot be confirmed. */
  warning?: string;
  /** An earlier attempt had already recorded it. */
  alreadyConfirmed?: boolean;
  error?: string;
  /** Omit it when it cannot be confirmed or retried. */
  onConfirm?: () => void;
  onDiscard: () => void;
}

export function ActionCard({
  alreadyConfirmed = false,
  amount,
  details,
  error,
  expiresAt,
  id,
  name,
  onConfirm,
  onDiscard,
  status,
  type,
  warning,
}: ActionCardProps) {
  const { chat: t, common } = useMessages();
  const live = status === "pending" || status === "confirming";
  const title = type ? common.types[type] : (name ?? "");
  const statusText = {
    pending: t.pendingNote(expiresAt),
    confirming: t.confirmingNote,
    confirmed: alreadyConfirmed ? t.alreadyConfirmedNote : t.confirmedNote,
    expired: t.expiredNote,
    error: "",
  }[status];

  return (
    <section
      id={id}
      tabIndex={-1}
      aria-label={t.proposal(amount ? `${title} ${amount}` : title)}
      // Dashed until it is really recorded; solid once it is.
      className={`flex animate-rise flex-col gap-5 border p-4 shadow-lift sm:ml-12 sm:max-w-lg sm:p-6 ${
        {
          pending: "border-dashed border-ink",
          confirming: "border-dashed border-ink",
          confirmed: "border-ink",
          expired: "border-dashed border-line-strong",
          error: "border-dashed border-danger",
        }[status]
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="flex items-center gap-3 font-medium wrap-anywhere">
          {type ? <MovementIcon type={type} /> : null}
          {title}
        </p>
        <p className="text-sm text-muted">{t.status[status]}</p>
      </div>
      {type && amount ? (
        <p className="text-4xl tracking-[-0.04em] wrap-anywhere sm:text-5xl">
          <Money type={type}>{amount}</Money>
        </p>
      ) : null}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
        {details.map(([label, value]) => (
          <Fragment key={label}>
            <dt className="text-muted">{label}</dt>
            <dd className="wrap-anywhere">{value}</dd>
          </Fragment>
        ))}
      </dl>
      {warning ? (
        <p className="text-sm font-medium text-danger">{warning}</p>
      ) : null}
      <p
        className={
          status === "confirmed"
            ? "font-medium text-income"
            : "text-sm text-muted empty:hidden"
        }
        role="status"
      >
        {statusText}
      </p>
      {status === "error" ? (
        <p className="text-sm font-medium text-danger" role="alert">
          {error ?? t.confirmFailed}
        </p>
      ) : null}
      {live || status === "error" ? (
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          {onConfirm || status === "confirming" ? (
            <Button disabled={status === "confirming"} onClick={onConfirm}>
              {status === "confirming"
                ? t.confirming
                : status === "error"
                  ? t.retry
                  : t.confirm}
            </Button>
          ) : null}
          <Button
            disabled={status === "confirming"}
            onClick={onDiscard}
            variant="ghost"
          >
            {t.discard}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

export function ChatWelcome({
  onSelect,
}: {
  onSelect: (suggestion: string) => void;
}) {
  const t = useMessages().chat;
  return (
    <section
      aria-labelledby="chat-welcome-title"
      className="flex flex-col gap-8"
    >
      <div className="panel sm:py-10">
        <AssistantDiagram />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="text-3xl font-medium tracking-[-0.035em] text-balance">
          <h2 id="chat-welcome-title">{t.welcomeTitle}</h2>
          <p className="text-muted">{t.welcomeNote}</p>
        </div>
        <ul className="rows">
          {t.suggestions.map((suggestion) => (
            <li key={suggestion}>
              <button
                className="group flex min-h-12 w-full cursor-pointer items-center justify-between gap-4 py-2 text-left transition-colors hover:bg-panel hover:px-3"
                onClick={() => onSelect(suggestion)}
                type="button"
              >
                {suggestion}
                <span
                  aria-hidden="true"
                  className="text-muted group-hover:text-ink"
                >
                  →
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

interface ChatComposerProps extends Omit<ComponentProps<"textarea">, "onSubmit"> {
  pending?: boolean;
  onSubmit: ComponentProps<"form">["onSubmit"];
}

export function ChatComposer({
  onSubmit,
  pending = false,
  ...props
}: ChatComposerProps) {
  const t = useMessages().chat;
  return (
    <form className="flex flex-col gap-2" onSubmit={onSubmit}>
      <div className="flex items-end gap-2 border border-ink p-2 has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-ink">
        <textarea
          aria-label={t.inputLabel}
          className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none px-2 py-2.5 text-lg leading-6 tracking-tight placeholder:text-muted focus-visible:outline-hidden"
          maxLength={4000}
          placeholder={t.placeholder}
          rows={1}
          {...props}
        />
        <Button disabled={pending} type="submit">
          {t.send}
        </Button>
      </div>
      <p className="text-xs text-muted">
        {t.disclaimer}
      </p>
    </form>
  );
}
