"use client";

import { cents } from "@/lib/cents";
import { useMessages } from "@/lib/i18n/client";

// Thin-line geometry. Decorative: the figures are always written next to it.
const line = {
  "aria-hidden": true,
  fill: "none",
  stroke: "currentColor",
  vectorEffect: "non-scaling-stroke",
} as const;

// A speech bubble holding a money sign: Money + Assistant. The sign pulses
// while the assistant thinks.
const bubble = "M12 2a10 10 0 1 1-5.2 18.5L2 22l1.5-4.8A10 10 0 0 1 12 2Z";
const sign =
  "M15 9c-.5-1-1.6-1.6-3-1.6-1.7 0-3 .9-3 2.3s1.3 1.9 3 2.3 3 .9 3 2.3-1.3 2.3-3 2.3c-1.4 0-2.5-.6-3-1.6M12 5.5v1.9m0 9.2v1.9";

export function Mark({
  className = "size-6",
  thinking = false,
}: {
  className?: string;
  thinking?: boolean;
}) {
  return (
    <svg {...line} className={`shrink-0 ${className}`} viewBox="0 0 24 24">
      <path d={bubble} strokeLinejoin="round" strokeWidth="1.5" />
      <path
        className={thinking ? "motion-safe:animate-pulse" : ""}
        d={sign}
        strokeLinecap="round"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function Tag({ children, x, y }: { children: string; x: number; y: number }) {
  const width = children.length * 7.2 + 20;
  return (
    <g>
      <rect
        className="fill-panel"
        height="26"
        width={width}
        x={x - width / 2}
        y={y - 13}
      />
      <text
        className="fill-ink text-[13px]"
        dominantBaseline="central"
        stroke="none"
        textAnchor="middle"
        x={x}
        y={y}
      >
        {children}
      </text>
    </g>
  );
}

const MAX_COINS = 8;

function CoinStack({ coins, x }: { coins: number; x: number }) {
  if (coins === 0) {
    return <ellipse cx={x} cy="140" rx="36" ry="9" strokeDasharray="4 6" />;
  }
  return Array.from({ length: coins }, (_, index) => {
    const top = 129 - index * 11;
    return (
      <g
        className="fill-panel animate-drop"
        key={index}
        style={{ animationDelay: `${index * 60}ms` }}
      >
        <path d={`M${x - 36} ${top}v11a36 9 0 0 0 72 0v-11`} fill="inherit" />
        <ellipse cx={x} cy={top} fill="inherit" rx="36" ry="9" />
      </g>
    );
  });
}

// Coin stacks proportional to the month's income and expense, watched by the
// assistant. Drawing only: amounts stay exact strings.
export function BalanceDiagram({
  expense,
  income,
}: {
  expense: string;
  income: string;
}) {
  const t = useMessages().charts;
  const values = [Number(cents(income)), Number(cents(expense))];
  const max = Math.max(...values, 1);
  const [earned, spent] = values.map((value) =>
    value > 0 ? Math.max(1, Math.round((value / max) * MAX_COINS)) : 0,
  );
  return (
    <svg {...line} className="w-full max-w-sm" viewBox="0 0 360 180">
      <path d="M8 150H352" />
      <CoinStack coins={earned} x={82} />
      <CoinStack coins={spent} x={278} />
      {/* The assistant arrives once the coins have landed. */}
      <g className="animate-rise [animation-delay:500ms]">
        <g transform="translate(150 24) scale(2.5)">
          <path className="fill-panel" d={bubble} vectorEffect="non-scaling-stroke" />
          <path d={sign} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </g>
      </g>
      <path d="M126 96H146M214 96H234" strokeDasharray="3 5" />
      <Tag x={82} y={166}>
        {t.income}
      </Tag>
      <Tag x={278} y={166}>
        {t.expense}
      </Tag>
    </svg>
  );
}

// What the assistant can read, in orbit around the question.
export function AssistantDiagram() {
  const t = useMessages().charts;
  return (
    <svg {...line} className="h-52 w-full sm:h-auto"
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 640 260"
    >
      <path d="M16 130H624" strokeDasharray="8 6" />
      <circle cx="320" cy="130" r="44" />
      <circle
        className="origin-[320px_130px] animate-orbit"
        cx="320"
        cy="130"
        r="82"
        strokeDasharray="4 7"
      />
      <circle cx="320" cy="130" r="118" />
      <circle cx="202" cy="130" r="72" />
      <circle cx="438" cy="130" r="72" />
      <circle cx="320" cy="130" fill="currentColor" r="7" />
      <path
        className="fill-panel"
        d="M12 126h8v8h-8zM620 126h8v8h-8zM316 8h8v8h-8zM316 244h8v8h-8z"
      />
      <Tag x={196} y={58}>
        {t.accounts}
      </Tag>
      <Tag x={446} y={184}>
        {t.budgets}
      </Tag>
      <Tag x={320} y={212}>
        {t.movements}
      </Tag>
    </svg>
  );
}
