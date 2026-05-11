import { NextRequest, NextResponse } from "next/server";
import {
  withRankingClient,
  getExistingPlayerNames,
  formatPlayerName,
} from "@/lib/ranking-db";
import { loadPlayergroupsJson, removeTokenFiles } from "@/lib/temp-store";
import type { PlayerGroup } from "@/services/playergroups-csv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

interface InsertedRow {
  id: number;
  name: string;
  nickname: string;
  network: string;
}

export async function POST(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  if (!token) {
    return NextResponse.json(
      { success: false, error: "Token nao informado" },
      { status: 400 }
    );
  }

  const playergroups = await loadPlayergroupsJson<PlayerGroup[]>(token);
  if (!playergroups) {
    return NextResponse.json(
      {
        success: false,
        error: "Sessao expirada ou token invalido. Refaca o upload.",
      },
      { status: 400 }
    );
  }

  if (playergroups.length === 0) {
    await removeTokenFiles(token);
    return NextResponse.json({
      success: true,
      inserted: 0,
      errors: [],
      data: [],
    });
  }

  try {
    const { inserted, errors } = await withRankingClient(async (client) => {
      const inserted: InsertedRow[] = [];
      const errors: string[] = [];

      await client.query("BEGIN");
      try {
        await client.query(
          "LOCK TABLE players IN SHARE ROW EXCLUSIVE MODE"
        );

        const maxRes = await client.query<{ max: number | null }>(
          "SELECT COALESCE(MAX(id), 0) AS max FROM players"
        );
        let nextId = Number(maxRes.rows[0]?.max ?? 0) + 1;

        const existingNames = await getExistingPlayerNames(client);

        for (const pg of playergroups) {
          const nickname = pg.playergroup;
          if (!nickname) {
            errors.push('PlayerGroup sem "playergroup" definido.');
            continue;
          }

          try {
            const dup = await client.query(
              "SELECT 1 FROM players WHERE nickname = $1",
              [nickname]
            );
            if (dup.rowCount && dup.rowCount > 0) {
              errors.push(`PlayerGroup ${nickname} ja existe no banco.`);
              continue;
            }

            const formatted = formatPlayerName(pg.nome_jogador, existingNames);

            const insRes = await client.query<InsertedRow>(
              `INSERT INTO players (id, name, nickname, network)
               VALUES ($1, $2, $3, $4)
               RETURNING id, name, nickname, network`,
              [nextId, formatted, nickname, "PlayerGroup"]
            );

            const row = insRes.rows[0];
            inserted.push(row);
            existingNames.push(formatted);
            nextId += 1;
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            errors.push(`Erro ao inserir ${nickname}: ${msg}`);
          }
        }

        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      }

      return { inserted, errors };
    });

    await removeTokenFiles(token);

    return NextResponse.json({
      success: true,
      inserted: inserted.length,
      errors,
      data: inserted,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { success: false, error: `Erro no banco de dados: ${msg}` },
      { status: 500 }
    );
  }
}
