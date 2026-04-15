import { NextResponse } from "next/server";
import { getConnectionState, getInstanceInfo, validateEvolutionCredentials } from "@/services/evolution";

export async function GET() {
  const creds = validateEvolutionCredentials();
  if (!creds.valid) {
    return NextResponse.json({ connected: false, error: creds.error });
  }

  try {
    const [state, info] = await Promise.all([
      getConnectionState().catch(() => null),
      getInstanceInfo().catch(() => null),
    ]);

    return NextResponse.json({
      connected: state?.instance?.state === "open" || state?.state === "open",
      state: state?.instance?.state || state?.state || "unknown",
      profileName: info?.profileName || null,
      profilePicUrl: info?.profilePicUrl || null,
      ownerJid: info?.ownerJid || null,
      messageCount: info?._count?.Message || 0,
      chatCount: info?._count?.Chat || 0,
      contactCount: info?._count?.Contact || 0,
    });
  } catch (error) {
    return NextResponse.json({ connected: false, error: String(error) });
  }
}
