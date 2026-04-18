/**
 * POST /api/discord/process
 *
 * Verifica novas mensagens nos canais configurados nas automações,
 * extrai telefones e dispara WhatsApp via Evolution API.
 *
 * Chame este endpoint periodicamente (ex: a cada 2 minutos via cron ou polling do frontend).
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendText } from "@/services/evolution";

const DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN || "";

// Padrões de extração de telefone brasileiro
// Aceita: 5519998371312 | +55 19 99837-1312 | (19) 99837-1312 | 19998371312
const PHONE_PATTERNS = [
  /(?:^|\s|\|)(\+?55\s?(?:\(?\d{2}\)?\s?)(?:9\s?\d{4}|\d{4})-?\s?\d{4})(?:\s|\||$)/g,
  /(?:^|\s|\|)((?:\(?\d{2}\)?\s?)?(?:9\s?\d{4}|\d{4})-?\s?\d{4})(?:\s|\||$)/g,
];

function extractPhone(text: string): string | null {
  for (const pattern of PHONE_PATTERNS) {
    pattern.lastIndex = 0;
    const match = pattern.exec(text);
    if (match?.[1]) {
      // Normaliza para apenas dígitos
      const digits = match[1].replace(/\D/g, "");
      // Garante que começa com 55 (Brasil)
      if (digits.length === 13 && digits.startsWith("55")) return digits;
      if (digits.length === 11) return `55${digits}`;
      if (digits.length === 10) return `55${digits}`;  // sem o 9
    }
  }
  return null;
}

function applyTemplate(
  template: string,
  vars: { autor: string; conteudo: string; canal: string; thread?: string; telefone?: string }
): string {
  return template
    .replace(/\{\{autor\}\}/gi, vars.autor)
    .replace(/\{\{conteudo\}\}/gi, vars.conteudo)
    .replace(/\{\{canal\}\}/gi, vars.canal)
    .replace(/\{\{thread\}\}/gi, vars.thread || "")
    .replace(/\{\{telefone\}\}/gi, vars.telefone || "");
}

async function discordFetch(path: string) {
  const res = await fetch(`https://discord.com/api/v10${path}`, {
    headers: { Authorization: `Bot ${DISCORD_BOT_TOKEN}`, "Content-Type": "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Discord ${res.status}: ${await res.text().catch(() => "")}`);
  return res.json();
}

export async function POST() {
  if (!DISCORD_BOT_TOKEN) {
    return NextResponse.json({ error: "DISCORD_BOT_TOKEN não configurado" }, { status: 400 });
  }

  const automations = await (prisma as any).discordAutomation.findMany({
    where: { isActive: true },
  });

  if (automations.length === 0) {
    return NextResponse.json({ processed: 0, message: "Nenhuma automação ativa" });
  }

  const results: {
    automationId: string;
    name: string;
    newMessages: number;
    dispatched: number;
    errors: string[];
  }[] = [];

  for (const automation of automations) {
    const result = { automationId: automation.id, name: automation.name, newMessages: 0, dispatched: 0, errors: [] as string[] };

    try {
      // Busca mensagens novas: after=lastMessageId para paginação incremental
      const afterParam = automation.lastMessageId ? `&after=${automation.lastMessageId}` : "";
      const messages: any[] = await discordFetch(
        `/channels/${automation.channelId}/messages?limit=20${afterParam}`
      ).catch(async () => {
        // Canal pode ser fórum — buscar via threads ativas
        const guildId = process.env.DISCORD_GUILD_ID || "";
        if (!guildId) return [];
        try {
          const active = await discordFetch(`/guilds/${guildId}/threads/active`);
          const threads = (active.threads as any[] || []).filter(
            (t: any) => t.parent_id === automation.channelId
          );

          const allMsgs: any[] = [];
          for (const thread of threads.slice(0, 10)) {
            try {
              const threadMsgs = await discordFetch(
                `/channels/${thread.id}/messages?limit=10${afterParam}`
              );
              for (const m of threadMsgs as any[]) {
                (m as any).__threadName = thread.name;
              }
              allMsgs.push(...(threadMsgs as any[]));
            } catch { /* thread sem acesso */ }
          }
          return allMsgs;
        } catch { return []; }
      });

      if (!Array.isArray(messages) || messages.length === 0) continue;

      // Mensagens mais antigas primeiro
      const sorted = [...messages].reverse();
      let newestId = automation.lastMessageId;

      for (const msg of sorted) {
        if (msg.type !== 0 && msg.type !== 19) continue; // só mensagens normais
        if (msg.author?.bot) continue; // ignora bots

        const content = (msg.content || "").trim();
        if (!content) continue;

        result.newMessages++;

        // Verifica trigger keyword (opcional)
        if (automation.triggerKeyword) {
          const kw = automation.triggerKeyword.toLowerCase();
          if (!content.toLowerCase().includes(kw)) {
            newestId = msg.id;
            continue;
          }
        }

        // Checa se já foi processado (idempotência)
        const alreadyProcessed = await (prisma as any).discordAutomationLog.findFirst({
          where: { automationId: automation.id, discordMsgId: msg.id },
        });
        if (alreadyProcessed) { newestId = msg.id; continue; }

        // Extrai telefone
        const phone = extractPhone(content);

        const logData: any = {
          automationId: automation.id,
          discordMsgId: msg.id,
          discordAuthor: msg.author?.global_name || msg.author?.username || "?",
          discordContent: content.slice(0, 500),
          threadName: (msg as any).__threadName || null,
          phoneExtracted: phone,
          whatsappSent: false,
        };

        if (!phone) {
          logData.error = "Nenhum telefone encontrado na mensagem";
          await (prisma as any).discordAutomationLog.create({ data: logData });
          newestId = msg.id;
          continue;
        }

        // Monta mensagem WhatsApp
        const whatsappMsg = applyTemplate(automation.whatsappTemplate, {
          autor: logData.discordAuthor,
          conteudo: content.slice(0, 300),
          canal: automation.channelName || automation.channelId,
          thread: (msg as any).__threadName,
          telefone: phone,
        });

        // Dispara WhatsApp
        try {
          await sendText(phone, whatsappMsg);
          logData.whatsappSent = true;
          logData.sentAt = new Date();
          result.dispatched++;
        } catch (err) {
          logData.error = String(err).slice(0, 300);
          result.errors.push(`${phone}: ${logData.error}`);
        }

        await (prisma as any).discordAutomationLog.create({ data: logData });
        newestId = msg.id;
      }

      // Atualiza o lastMessageId da automação
      if (newestId && newestId !== automation.lastMessageId) {
        await (prisma as any).discordAutomation.update({
          where: { id: automation.id },
          data: { lastMessageId: newestId, updatedAt: new Date() },
        });
      }
    } catch (err) {
      result.errors.push(String(err));
    }

    results.push(result);
  }

  const totalDispatched = results.reduce((a, r) => a + r.dispatched, 0);
  return NextResponse.json({ processed: results.length, totalDispatched, results });
}

// GET — retorna logs recentes de todas as automações
export async function GET() {
  try {
    const logs = await (prisma as any).discordAutomationLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        automation: { select: { name: true, channelName: true } },
      },
    });
    return NextResponse.json({ logs });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
