"use client";

import { useMemo } from "react";
import type { AlunoSnapshot } from "@/lib/aluno-db";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Activity } from "lucide-react";

interface Props {
  snapshots: AlunoSnapshot[];
}

function fmtRef(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}`;
}

export function EvolutionChart({ snapshots }: Props) {
  const data = useMemo(
    () =>
      snapshots.map((s) => ({
        ref: fmtRef(s.referencia),
        profit: s.profit ?? 0,
        volume: s.volume ?? 0,
        treinos: s.volume_treinos ?? 0,
      })),
    [snapshots]
  );

  if (data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
        <Activity className="h-8 w-8 text-neutral-700" />
        <p className="text-sm text-neutral-400">Sem snapshots ainda</p>
        <p className="text-xs text-neutral-600">A evolução aparece quando o job quinzenal rodar.</p>
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
          <XAxis dataKey="ref" tick={{ fontSize: 11, fill: "#737373" }} stroke="#404040" />
          <YAxis tick={{ fontSize: 11, fill: "#737373" }} stroke="#404040" />
          <Tooltip
            contentStyle={{ background: "#171717", border: "1px solid #404040", borderRadius: 8, fontSize: 12 }}
            labelStyle={{ color: "#a3a3a3" }}
          />
          <Line type="monotone" dataKey="profit" name="Profit (US$)" stroke="#22c55e" strokeWidth={2} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="volume" name="Volume" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="treinos" name="Treinos" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
