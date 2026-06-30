"use client";

import { useState, type ReactNode } from "react";

export interface TabDef {
  key: string;
  label: string;
  content: ReactNode;
}

export function StudentTabs({ tabs }: { tabs: TabDef[] }) {
  const [active, setActive] = useState(tabs[0]?.key);
  const current = tabs.find((t) => t.key === active) ?? tabs[0];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 border-b border-neutral-800/60 pb-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setActive(t.key)}
            className={`rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
              t.key === active
                ? "bg-primary-500/10 text-primary-500"
                : "text-neutral-400 hover:bg-neutral-800/60 hover:text-neutral-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div>{current?.content}</div>
    </div>
  );
}
