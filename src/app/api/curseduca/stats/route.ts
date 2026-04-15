import { NextResponse } from "next/server";
import { getEnrollments, getMembers, getGroups, validateCredentials } from "@/services/curseduca";

export async function GET() {
  const creds = validateCredentials();
  if (!creds.valid) {
    return NextResponse.json({ error: creds.error }, { status: 400 });
  }

  try {
    // Fetch 1 record from each endpoint just to read totalCount from metadata
    const [enrollments, members, groups] = await Promise.all([
      getEnrollments({ limit: 1, offset: 0 }),
      getMembers({ limit: 1, offset: 0 }),
      getGroups({ limit: 1, offset: 0 }),
    ]);

    const [activeMembers, inactiveMembers] = await Promise.all([
      getMembers({ limit: 1, offset: 0, situation: "ACTIVE" }),
      getMembers({ limit: 1, offset: 0, situation: "INACTIVE" }),
    ]);

    return NextResponse.json({
      curseduca: {
        enrollments: {
          total: enrollments.metadata?.totalCount ?? "N/A",
        },
        members: {
          total: members.metadata?.totalCount ?? "N/A",
          active: activeMembers.metadata?.totalCount ?? "N/A",
          inactive: inactiveMembers.metadata?.totalCount ?? "N/A",
        },
        groups: {
          total: groups.metadata?.totalCount ?? "N/A",
        },
      },
      note: "Dados diretos da API Curseduca (não do banco local)",
    });
  } catch (err) {
    return NextResponse.json({ error: "Falha ao consultar Curseduca", details: String(err) }, { status: 502 });
  }
}
