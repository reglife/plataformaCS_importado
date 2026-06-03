import { NextRequest, NextResponse } from "next/server";
import { loadSummary, dateRange } from "@/lib/transitions";
import { subDays, endOfDay, startOfDay } from "date-fns";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);

    const today = new Date();
    const defaultFrom = startOfDay(subDays(today, 29));
    const defaultTo   = endOfDay(today);

    const fromParam = searchParams.get("from");
    const toParam   = searchParams.get("to");
    const memberGroups = searchParams.getAll("memberGroup").filter(Boolean);
    const includeAllTransitions = searchParams.get("includeAllTransitions") === "true";

    const { from, to } = fromParam && toParam
      ? dateRange(fromParam, toParam)
      : { from: defaultFrom, to: defaultTo };

    const payload = await loadSummary({ from, to, memberGroups, includeAllTransitions });
    return NextResponse.json(payload);
  } catch (err) {
    console.error("[transitions/summary] error:", err);
    return NextResponse.json({ error: "Falha ao agregar transicoes", details: String(err) }, { status: 500 });
  }
}
