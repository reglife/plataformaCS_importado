import { NextResponse } from "next/server";

function getToken() { return process.env.DISCORD_BOT_TOKEN || ""; }
function getGuildId() { return process.env.DISCORD_GUILD_ID || ""; }
function getChannelIds(): string[] {
  const raw = process.env.DISCORD_CHANNEL_IDS || "";
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

async function discordFetch(path: string, token: string) {
  const res = await fetch(`https://discord.com/api/v10${path}`, {
    headers: {
      Authorization: `Bot ${token}`,
      "Content-Type": "application/json",
    },
    // No Next.js cache — always fresh data
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Discord API ${res.status} ${path}: ${text.slice(0, 200)}`);
  }
  return res.json();
}

const EMPTY = {
  connected: false,
  guild: null,
  channels: [],
  recentActivity: [],
  topMembers: [],
  dailyMessages: [],
};

export async function GET() {
  const token = getToken();
  const guildId = getGuildId();
  const channelIds = getChannelIds();

  if (!token || !guildId) {
    return NextResponse.json({
      ...EMPTY,
      error: "DISCORD_BOT_TOKEN ou DISCORD_GUILD_ID não configurados",
    });
  }

  try {
    // Guild info + all channels in parallel
    const [guild, allChannels] = await Promise.all([
      discordFetch(`/guilds/${guildId}?with_counts=true`, token),
      discordFetch(`/guilds/${guildId}/channels`, token),
    ]);

    const iconUrl = guild.icon
      ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128`
      : null;

    // All text channels (type 0 = GUILD_TEXT, type 5 = GUILD_ANNOUNCEMENT)
    const textChannels = (allChannels as any[])
      .filter((c) => c.type === 0 || c.type === 5)
      .map((c) => ({
        id: c.id,
        name: c.name as string,
        type: c.type as number,
        messageCount: 0,
        lastActivity: null as string | null,
      }));

    // Decide which channels to pull messages from
    const monitored = channelIds.length > 0
      ? channelIds
      : textChannels.slice(0, 5).map((c) => c.id);

    const recentActivity: {
      id: string;
      content: string;
      author: string;
      authorAvatar: string | null;
      channelName: string;
      timestamp: string;
    }[] = [];

    const authorCount: Record<string, {
      count: number;
      displayName: string;
      avatar: string | null;
    }> = {};

    // Fetch up to 100 messages per monitored channel
    await Promise.allSettled(
      monitored.map(async (channelId) => {
        try {
          const messages = await discordFetch(
            `/channels/${channelId}/messages?limit=100`,
            token
          );

          // Find matching channel name (may not be in allChannels if bot lacks access)
          const ch = textChannels.find((c) => c.id === channelId);
          let channelName = ch?.name || channelId;

          // Try to resolve channel name if not found
          if (!ch) {
            try {
              const chInfo = await discordFetch(`/channels/${channelId}`, token);
              channelName = chInfo.name || channelId;
              // Add it to textChannels
              textChannels.push({
                id: channelId,
                name: channelName,
                type: chInfo.type,
                messageCount: 0,
                lastActivity: null,
              });
            } catch { /* ignore */ }
          }

          for (const msg of messages as any[]) {
            // Only user messages (type 0 = DEFAULT, 19 = REPLY)
            if (msg.type !== 0 && msg.type !== 19) continue;
            const content = (msg.content || "").trim();
            if (!content) continue;

            recentActivity.push({
              id: msg.id,
              content: content.slice(0, 200),
              author: msg.author?.global_name || msg.author?.username || "?",
              authorAvatar: msg.author?.avatar
                ? `https://cdn.discordapp.com/avatars/${msg.author.id}/${msg.author.avatar}.png?size=32`
                : null,
              channelName,
              timestamp: msg.timestamp,
            });

            // Per-author count
            const aid = msg.author?.id;
            if (aid) {
              if (!authorCount[aid]) {
                authorCount[aid] = {
                  count: 0,
                  displayName: msg.author?.global_name || msg.author?.username || "?",
                  avatar: msg.author?.avatar
                    ? `https://cdn.discordapp.com/avatars/${msg.author.id}/${msg.author.avatar}.png?size=32`
                    : null,
                };
              }
              authorCount[aid].count++;
            }

            // Channel message count
            const chEntry = textChannels.find((c) => c.id === channelId);
            if (chEntry) {
              chEntry.messageCount++;
              if (!chEntry.lastActivity) chEntry.lastActivity = msg.timestamp;
            }
          }
        } catch (err) {
          console.warn(`Discord: failed to fetch channel ${channelId}:`, err);
        }
      })
    );

    // Sort activity newest first
    recentActivity.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    // Top members by message count
    const topMembers = Object.entries(authorCount)
      .map(([id, d]) => ({
        id,
        username: d.displayName,
        displayName: d.displayName,
        avatar: d.avatar,
        messageCount: d.count,
        joinedAt: "",
        roles: [],
      }))
      .sort((a, b) => b.messageCount - a.messageCount)
      .slice(0, 10);

    // Daily message buckets (last 7 days from fetched messages)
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
        memberCount: guild.approximate_member_count ?? guild.member_count ?? 0,
        onlineCount: guild.approximate_presence_count ?? 0,
        channelCount: textChannels.length,
        boostLevel: guild.premium_tier ?? 0,
      },
      channels: textChannels
        .filter((c) => monitored.includes(c.id) || c.messageCount > 0)
        .sort((a, b) => b.messageCount - a.messageCount),
      recentActivity: recentActivity.slice(0, 30),
      topMembers,
      dailyMessages,
    });
  } catch (error) {
    console.error("Discord stats error:", error);
    return NextResponse.json(
      { ...EMPTY, error: String(error) },
      { status: 200 }
    );
  }
}
