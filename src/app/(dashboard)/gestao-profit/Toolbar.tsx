"use client";

import { Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { BuyinClass } from "@/lib/ranking-db";

const ALL_CLASSES: BuyinClass[] = ["LOW", "MEDIUM", "HIGH"];

interface ToolbarProps {
  search: string;
  onSearchChange: (v: string) => void;
  classes: Set<BuyinClass>;
  onToggleClass: (c: BuyinClass) => void;
  thresholds?: {
    low1k: number;
    high1k: number;
    low10k: number;
    high10k: number;
    onChange: (key: "low1k" | "high1k" | "low10k" | "high10k", v: number) => void;
  };
}

export function Toolbar({
  search,
  onSearchChange,
  classes,
  onToggleClass,
  thresholds,
}: ToolbarProps) {
  return (
    <Card className="p-4 space-y-4">
      <div className="flex items-center gap-2">
        <Search className="h-4 w-4 text-neutral-500" />
        <Input
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Buscar por nome ou nickname..."
          className="h-9"
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
            Buyin classes:
          </span>
          {ALL_CLASSES.map((c) => (
            <label
              key={c}
              className="flex items-center gap-1.5 text-xs text-neutral-300 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={classes.has(c)}
                onChange={() => onToggleClass(c)}
                className="h-3.5 w-3.5 accent-primary-500"
              />
              {c}
            </label>
          ))}
        </div>

        {thresholds && (
          <>
            <div className="flex items-center gap-2 text-xs text-neutral-400">
              <span className="font-semibold text-neutral-300">1k:</span>
              de
              <Input
                type="number"
                value={thresholds.low1k}
                onChange={(e) =>
                  thresholds.onChange("low1k", Number(e.target.value) || 0)
                }
                className="h-7 w-20 text-xs"
              />
              a
              <Input
                type="number"
                value={thresholds.high1k}
                onChange={(e) =>
                  thresholds.onChange("high1k", Number(e.target.value) || 0)
                }
                className="h-7 w-20 text-xs"
              />
            </div>

            <div className="flex items-center gap-2 text-xs text-neutral-400">
              <span className="font-semibold text-neutral-300">10k:</span>
              de
              <Input
                type="number"
                value={thresholds.low10k}
                onChange={(e) =>
                  thresholds.onChange("low10k", Number(e.target.value) || 0)
                }
                className="h-7 w-24 text-xs"
              />
              a
              <Input
                type="number"
                value={thresholds.high10k}
                onChange={(e) =>
                  thresholds.onChange("high10k", Number(e.target.value) || 0)
                }
                className="h-7 w-24 text-xs"
              />
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
