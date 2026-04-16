import { NextResponse } from "next/server";

const DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN || "";
const DISCORD_GUILD_ID = process.env.DISCORD_GUILD_ID || "";

async function discordFetch(path: string) {
  const res = await fetch(`https://discord.com/api/v10${path}`, {
    headers: {
      Authorization: `Bot ${DISCORD_BOT_TOKEN}`,
      "Content-Type": "application/json",
    },
    next: { revalidate: 60 }, // cache 60s
  });
  if (!res.ok) {
    throw new Error(`Discord API ${res.status}: ${await res.text().catch(() => "")}`);
  }
  return res.json();
}

export async function GET() {
  if (!DISCORD_BOT_TOKEN || !DISCORD_GUILD_ID) {
    return NextResponse.json({
      connected: false,
      guild: null,
      channels: [],
      recentActivity: [],
      topMembers: [],
      dailyMessages: [],
      error: "DISCORD_BOT_TOKEN ou DISCORD_GUILD_ID não configurados",
    });
  }

  try {
    // Fetch guild with approximate member counts
    const [guild, channels] = await Promise.all([
      discordFetch(`/guilds/${DISCORD_GUILD_ID}?with_counts=true`),
      discordFetch(`/guilds/${DISCORD_GUILD_ID}/channels`),
    ]);

    // Build icon URL
    const iconUrl = guild.icon
      ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128`
      : null;

    // Filter text channels only
    const textChannels = (channels as any[])
      .filter((c) => c.type === 0) // GUILD_TEXT
      .map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        messageCount: 0,
        lastActivity: null as string | null,
      }));

    // Fetch recent messages from the most visible text channels (up to 5)
    const monitoredChannelIds = process.env.DISCORD_CHANNEL_IDS
      ? process.env.DISCORD_CHANNEL_IDS.split(",").map((s) => s.trim())
      : textChannels.slice(0, 5).map((c) => c.id);

    const recentActivity: any[] = [];
    const authorMessageCount: Record<string, { count: number; displayName: string; avatar: string | null }> = {};

    await Promise.allSettled(
      monitoredChannelIds.map(async (channelId) => {
        try {
          const messages = await discordFetch(
            `/channels/${channelId}/messages?limit=50`
          );
          const ch = textChannels.find((c) => c.id === channelId);

          for (const msg of messages as any[]) {
            if (msg.type !== 0 && msg.type !== 19) continue; // only normal + reply messages
            if (!msg.content?.trim()) continue;

            // Add to recent activity
            recentActivity.push({
              id: msg.id,
              content: msg.content.slice(0, 150),
              author: msg.author?.global_name || msg.author?.username || "Desconhecido",
              authorAvatar: msg.author?.avatar
                ? `https://cdn.discordapp.com/avatars/${msg.author.id}/${msg.author.avatar}.png?size=32`
                : null,
              channelName: ch?.name || channelId,
              timestamp: msg.timestamp,
            });

            // Count per author
            const authorId = msg.author?.id;
            if (authorId) {
              if (!authorMessageCount[authorId]) {
                authorMessageCount[authorId] = {
                  count: 0,
                  displayName: msg.author?.global_name || msg.author?.username || "?",
                  avatar: msg.author?.avatar
                    ? `https://cdn.discordapp.com/avatars/${msg.author.id}/${msg.author.avatar}.png?size=32`
                    : null,
                };
              }
              authorMessageCount[authorId].count++;
            }

            // Update channel message count
            if (ch) ch.messageCount++;
          }

          // Last activity from first message
          if ((messages as any[]).length > 0 && ch) {
            ch.lastActivity = (messages as any[])[0].timestamp;
          }
        } catch {
          // ignore per-channel errors
        }
      })
    );

    // Sort recent activity by timestamp desc
    recentActivity.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    // Build top members
    const topMembers = Object.entries(authorMessageCount)
      .map(([id, data]) => ({
        id,
        username: data.displayName,
        displayName: data.displayName,
        avatar: data.avatar,
        messageCount: data.count,
        joinedAt: "",
        roles: [],
      }))
      .sort((a, b) => b.messageCount - a.messageCount)
      .slice(0, 10);

    // Daily message counts (rough estimate from recent activity)
    const dailyMap: Record<string, number> = {};
    for (const msg of recentActivity) {
      const day = msg.timestamp.slice(0, 10);
      dailyMap[day] = (dailyMap[day] || 0) + 1;
    }
    const dailyMessages = Object.entries(dailyMap)
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-7);

    return NextResponse.json({
      connected: true,
      guild: {
        id: guild.id,
        name: guild.name,
        iconUrl,
        memberCount: guild.approximate_member_count || guild.member_count || 0,
        onlineCount: guild.approximate_presence_count || 0,
        channelCount: textChannels.length,
        boostLevel: guild.premium_tier || 0,
      },
      channels: textChannels.filter((c) => c.messageCount > 0 || monitoredChannelIds.includes(c.id)),
      recentActivity: recentActivity.slice(0, 20),
      topMembers,
      dailyMessages,
    });
  } catch (error) {
    console.error("Discord stats error:", error);
    return NextResponse.json(
      {
        connected: false,
        guild: null,
        channels: [],
        recentActivity: [],
        topMembers: [],
        dailyMessages: [],
        error: String(error),
      },
      { status: 200 } // return 200 so frontend doesn't break
    );
  }
}
