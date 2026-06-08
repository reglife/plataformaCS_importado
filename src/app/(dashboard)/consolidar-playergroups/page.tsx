import {
  listPlayergroupsForConsolidation,
  type PlayergroupListItem,
} from "@/lib/ranking-db";
import { ConsolidatePicker } from "./ConsolidatePicker";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function ConsolidarPlayergroupsPage() {
  let initial: PlayergroupListItem[] = [];
  let loadError: string | null = null;
  try {
    initial = await listPlayergroupsForConsolidation();
  } catch (err) {
    loadError = err instanceof Error ? err.message : String(err);
  }
  return (
    <div className="space-y-5 pb-6 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-neutral-100">
          Consolidar PlayerGroups em RegLife-COM
        </h1>
        <p className="text-sm text-neutral-500 mt-1">
          Selecione playergroups existentes no banco do Ranking. O sistema busca
          os membros de cada um na SharkScope e adiciona todos ao{" "}
          <code className="text-neutral-300">RegLife-COM</code>. Esta pagina nao
          altera o banco do Ranking.
        </p>
      </div>
      <ConsolidatePicker initial={initial} loadError={loadError} />
    </div>
  );
}
