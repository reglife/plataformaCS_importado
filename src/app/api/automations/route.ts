import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * Automations engine - runs health checks and creates auto-tasks.
 * Call this via cron job: POST /api/automations
 *
 * Automations:
 * 1. Alert when health score < 40 (create task + notification)
 * 2. Auto-task for students without access in 7+ days
 * 3. Auto-task for students with progress stagnated
 * 4. Celebrate students who complete 100%
 * 5. Onboarding follow-up for new students (3 days)
 */
export async function POST(req: NextRequest) {
  try {
    const results = {
      healthAlerts: 0,
      inactivityAlerts: 0,
      stagnationAlerts: 0,
      celebrations: 0,
      onboardingFollowups: 0,
    };

    const csMembers = await prisma.csMember.findMany({
      where: { isActive: true },
      select: { id: true },
    });

    if (csMembers.length === 0) {
      return NextResponse.json({ error: "No active CS members" }, { status: 400 });
    }

    // 1. Health score < 40 — create recovery task
    const atRiskStudents = await prisma.student.findMany({
      where: {
        healthScore: { lt: 40 },
        status: { not: "CHURNED" },
      },
      select: { id: true, name: true, csMemberId: true, healthScore: true },
    });

    for (const student of atRiskStudents) {
      const csMemberId = student.csMemberId || csMembers[0].id;

      // Check if already has a pending recovery task
      const existingTask = await prisma.task.findFirst({
        where: {
          studentId: student.id,
          type: "RECOVERY",
          status: { in: ["PENDING", "IN_PROGRESS"] },
        },
      });

      if (!existingTask) {
        await prisma.task.create({
          data: {
            title: `[AUTO] Recuperar aluno: ${student.name}`,
            description: `Health score critico: ${student.healthScore}. Entrar em contato urgente.`,
            type: "RECOVERY",
            priority: student.healthScore < 20 ? "URGENT" : "HIGH",
            csMemberId,
            studentId: student.id,
            dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000), // tomorrow
          },
        });

        await prisma.notification.create({
          data: {
            csMemberId,
            type: "HEALTH_ALERT",
            title: `Alerta: ${student.name} com health ${student.healthScore}`,
            message: `O aluno ${student.name} esta com health score critico (${student.healthScore}). Uma tarefa de recuperacao foi criada automaticamente.`,
            studentId: student.id,
          },
        });

        results.healthAlerts++;
      }
    }

    // 2. No access in 7+ days — create follow-up task
    const inactiveStudents = await prisma.student.findMany({
      where: {
        status: "ACTIVE",
        lastAccessAt: {
          lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
        },
      },
      select: { id: true, name: true, csMemberId: true, lastAccessAt: true },
    });

    for (const student of inactiveStudents) {
      const csMemberId = student.csMemberId || csMembers[0].id;

      const existingTask = await prisma.task.findFirst({
        where: {
          studentId: student.id,
          type: "FOLLOW_UP",
          status: { in: ["PENDING", "IN_PROGRESS"] },
        },
      });

      if (!existingTask) {
        const daysSince = student.lastAccessAt
          ? Math.floor((Date.now() - new Date(student.lastAccessAt).getTime()) / (1000 * 60 * 60 * 24))
          : 0;

        await prisma.task.create({
          data: {
            title: `[AUTO] Follow-up: ${student.name} sem acessar ha ${daysSince} dias`,
            description: `Ultimo acesso: ${student.lastAccessAt ? new Date(student.lastAccessAt).toLocaleDateString("pt-BR") : "nunca"}. Verificar se precisa de ajuda.`,
            type: "FOLLOW_UP",
            priority: daysSince > 14 ? "HIGH" : "MEDIUM",
            csMemberId,
            studentId: student.id,
            dueDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
          },
        });
        results.inactivityAlerts++;
      }
    }

    // 3. Progress stagnated (same progress for 14+ days, below 50%)
    const stagnatedStudents = await prisma.student.findMany({
      where: {
        status: "ACTIVE",
        progressPercent: { lt: 50, gt: 0 },
        updatedAt: {
          lt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
        },
      },
      select: { id: true, name: true, csMemberId: true, progressPercent: true },
    });

    for (const student of stagnatedStudents) {
      const csMemberId = student.csMemberId || csMembers[0].id;

      const existingTask = await prisma.task.findFirst({
        where: {
          studentId: student.id,
          type: "CHECK_IN",
          status: { in: ["PENDING", "IN_PROGRESS"] },
        },
      });

      if (!existingTask) {
        await prisma.task.create({
          data: {
            title: `[AUTO] Check-in: ${student.name} com progresso estagnado`,
            description: `Progresso parado em ${Math.round(student.progressPercent)}%. Entender bloqueios.`,
            type: "CHECK_IN",
            priority: "MEDIUM",
            csMemberId,
            studentId: student.id,
            dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
          },
        });
        results.stagnationAlerts++;
      }
    }

    // 4. Celebrate 100% completion
    const completedStudents = await prisma.student.findMany({
      where: {
        progressPercent: { gte: 100 },
        status: "ACTIVE",
      },
      select: { id: true, name: true, csMemberId: true },
    });

    for (const student of completedStudents) {
      const csMemberId = student.csMemberId || csMembers[0].id;

      const existingTask = await prisma.task.findFirst({
        where: {
          studentId: student.id,
          type: "SUCCESS_CASE",
          status: { in: ["PENDING", "IN_PROGRESS"] },
        },
      });

      if (!existingTask) {
        await prisma.task.create({
          data: {
            title: `[AUTO] Caso de sucesso: ${student.name} completou 100%`,
            description: `Aluno completou todo o conteudo! Coletar depoimento e registrar caso de sucesso.`,
            type: "SUCCESS_CASE",
            priority: "MEDIUM",
            csMemberId,
            studentId: student.id,
            dueDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
          },
        });

        await prisma.notification.create({
          data: {
            csMemberId,
            type: "SUCCESS_ALERT",
            title: `${student.name} completou 100% do curso!`,
            message: `Oportunidade de caso de sucesso. Uma tarefa foi criada automaticamente.`,
            studentId: student.id,
          },
        });

        results.celebrations++;
      }
    }

    // 5. Onboarding follow-up (enrolled 3 days ago, progress < 10%)
    const newStudents = await prisma.student.findMany({
      where: {
        segment: "ONBOARDING",
        progressPercent: { lt: 10 },
        enrollmentDate: {
          gte: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000),
          lte: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        },
      },
      select: { id: true, name: true, csMemberId: true },
    });

    for (const student of newStudents) {
      const csMemberId = student.csMemberId || csMembers[0].id;

      const existingTask = await prisma.task.findFirst({
        where: {
          studentId: student.id,
          type: "ONBOARDING_CALL",
          status: { in: ["PENDING", "IN_PROGRESS"] },
        },
      });

      if (!existingTask) {
        await prisma.task.create({
          data: {
            title: `[AUTO] Onboarding: ${student.name} precisa de acompanhamento`,
            description: `Aluno novo com baixo engajamento inicial. Fazer call de onboarding.`,
            type: "ONBOARDING_CALL",
            priority: "HIGH",
            csMemberId,
            studentId: student.id,
            dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });
        results.onboardingFollowups++;
      }
    }

    return NextResponse.json({
      success: true,
      results,
      message: `Automacoes executadas: ${results.healthAlerts} alertas de health, ${results.inactivityAlerts} inatividade, ${results.stagnationAlerts} estagnacao, ${results.celebrations} celebracoes, ${results.onboardingFollowups} onboarding.`,
    });
  } catch (error) {
    console.error("Automations error:", error);
    return NextResponse.json({ error: "Automations failed" }, { status: 500 });
  }
}
