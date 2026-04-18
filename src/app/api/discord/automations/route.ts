import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// GET — lista todas as automações
export async function GET() {
  try {
    const automations = await (prisma as any).discordAutomation.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        logs: {
          orderBy: { createdAt: "desc" },
          take: 5,
        },
        _count: { select: { logs: true } },
      },
    });
    return NextResponse.json({ automations });
  } catch (error) {
    console.error("Discord automations GET error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

// POST — cria nova automação
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, channelId, channelName, triggerKeyword, whatsappTemplate } = body;

    if (!name || !channelId || !whatsappTemplate) {
      return NextResponse.json(
        { error: "name, channelId e whatsappTemplate são obrigatórios" },
        { status: 400 }
      );
    }

    const automation = await (prisma as any).discordAutomation.create({
      data: {
        name,
        channelId,
        channelName: channelName || null,
        triggerKeyword: triggerKeyword || null,
        whatsappTemplate,
        isActive: true,
      },
    });

    return NextResponse.json(automation, { status: 201 });
  } catch (error) {
    console.error("Discord automations POST error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

// PATCH — atualiza (toggle ativo/inativo, edita template etc.)
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, ...data } = body;

    if (!id) return NextResponse.json({ error: "id obrigatório" }, { status: 400 });

    const automation = await (prisma as any).discordAutomation.update({
      where: { id },
      data: { ...data, updatedAt: new Date() },
    });

    return NextResponse.json(automation);
  } catch (error) {
    console.error("Discord automations PATCH error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

// DELETE — remove automação
export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id obrigatório" }, { status: 400 });

    await (prisma as any).discordAutomation.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Discord automations DELETE error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
