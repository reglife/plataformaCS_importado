import { Card } from "@/components/ui/card";
import { TrendingDown, TrendingUp, Minus } from "lucide-react";

type Bucket = { expired: number; renewed: number; net: number };

type Props = {
  today: Bucket;
  last7d: Bucket;
  last30d: Bucket;
};

function netClass(net: number) {
  if (net > 0) return "text-emerald-400";
  if (net < 0) return "text-red-400";
  return "text-neutral-400";
}

function NetIcon({ net }: { net: number }) {
  if (net > 0) return <TrendingUp className="h-4 w-4 text-emerald-400" />;
  if (net < 0) return <TrendingDown className="h-4 w-4 text-red-400" />;
  return <Minus className="h-4 w-4 text-neutral-400" />;
}

function Bloc({ title, bucket }: { title: string; bucket: Bucket }) {
  return (
    <Card className="p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">{title}</p>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <div>
          <p className="text-[10px] uppercase text-neutral-500">Expiraram</p>
          <p className="mt-0.5 text-2xl font-semibold text-red-400">{bucket.expired}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase text-neutral-500">Renovaram</p>
          <p className="mt-0.5 text-2xl font-semibold text-emerald-400">{bucket.renewed}</p>
        </div>
        <div>
          <p className="text-[10px] uppercase text-neutral-500">Saldo</p>
          <div className="mt-0.5 flex items-center gap-1">
            <p className={`text-2xl font-semibold ${netClass(bucket.net)}`}>
              {bucket.net > 0 ? "+" : ""}{bucket.net}
            </p>
            <NetIcon net={bucket.net} />
          </div>
        </div>
      </div>
    </Card>
  );
}

export function TransitionsKpiCards({ today, last7d, last30d }: Props) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Bloc title="Hoje" bucket={today} />
      <Bloc title="Ultimos 7 dias" bucket={last7d} />
      <Bloc title="Ultimos 30 dias" bucket={last30d} />
    </div>
  );
}
