"use client";

import {
  LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer, Legend,
} from "recharts";
import { format, parseISO } from "date-fns";

type Daily = {
  date: string;
  expired: number;
  renewed: number;
  cancelled: number;
  reactivatedFromCancelled: number;
};

type Props = {
  daily: Daily[];
  includeAll: boolean;
};

export function TransitionsChart({ daily, includeAll }: Props) {
  const data = daily.map((d) => ({
    ...d,
    dayLabel: format(parseISO(d.date), "dd/MM"),
  }));

  return (
    <div className="rounded-xl border border-neutral-800/60 bg-background-secondary p-4">
      <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-neutral-500">
        Evolucao diaria
      </p>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 5, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#262626" />
            <XAxis dataKey="dayLabel" stroke="#737373" fontSize={11} />
            <YAxis stroke="#737373" fontSize={11} allowDecimals={false} />
            <Tooltip
              contentStyle={{ background: "#171717", border: "1px solid #404040", borderRadius: 8, fontSize: 12 }}
              labelStyle={{ color: "#a3a3a3" }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line type="monotone" dataKey="expired"  name="Expiraram" stroke="#f87171" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="renewed"  name="Renovaram" stroke="#34d399" strokeWidth={2} dot={false} />
            {includeAll && (
              <>
                <Line type="monotone" dataKey="cancelled" name="Cancelaram" stroke="#f87171" strokeDasharray="4 4" strokeWidth={1.5} dot={false} />
                <Line type="monotone" dataKey="reactivatedFromCancelled" name="Reativaram (de cancelado)" stroke="#34d399" strokeDasharray="4 4" strokeWidth={1.5} dot={false} />
              </>
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
