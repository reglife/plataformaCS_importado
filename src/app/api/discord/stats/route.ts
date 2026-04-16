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
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Discord API ${res.status} ${path}: ${text.slice(0, 200)}`);
  }
  return res.json();
}

// Tipos de canal Discord
const CHANNEL_TYPE_TEXT         = 0;
const CHANNEL_TYPE_ANNOUNCEMENT = 5;
const CHANNEL_TYPE_FORUM        = 15;
const CHANNEL_TYPE_MEDIA        = 16;

const EMPTY = {
  connected: false,
  guild: null,
  channels: [],
  recentActivity: [],
  topMembers: [],
  dailyMessages: [],
};

interface ActivityEntry {
  id: string;
  content: string;
  author: string;
  authorAvatar: string | null;
  channelName: string;
  threadName?: string;
  timestamp: string;
}

interface AuthorData {
  count: number;
  displayName: string;
  avatar: string | null;
}

function extractMsgContent(msg: any): string {
  // Tenta content direto
  if (msg.content?.trim()) return msg.content.trim().slice(0, 200);
  // Tenta embeds
  if (msg.embeds?.length) {
    const e = msg.embeds[0];
    return (e.title || e.description || "[embed]").slice(0, 200);
  }
  // Anexos
  if (msg.attachments?.length) return `[${msg.attachments[0].filename || "arquivo"}]`;
  return "";
}

function buildAvatar(author: any): string | null {
  if (!author?.avatar) return null;
  return `https://cdn.discordapp.com/avatars/${author.id}/${author.avatar}.png?size=32`;
}

async function fetchMessagesFromTextChannel(
  channelId: string,
  channelName: string,
  token: string,
  activity: ActivityEntry[],
  authorCount: Record<string, AuthorData>,
  chEntry: { messageCount: number; lastActivity: string | null }
) {
  const messages = await discordFetch(
    `/channels/${channelId}/messages?limit=100`,
    token
  );

  for (const msg of messages as any[]) {
    if (msg.type !== 0 && msg.type !== 19) continue; // só mensagens normais/reply
    const content = extractMsgContent(msg);
    if (!content) continue;

    activity.push({
      id: msg.id,
      content,
      author: msg.author?.global_name || msg.author?.username || "?",
      authorAvatar: buildAvatar(msg.author),
      channelName,
      timestamp: msg.timestamp,
    });

    const aid = msg.author?.id;
    if (aid) {
      if (!authorCount[aid]) {
        authorCount[aid] = {
          count: 0,
          displayName: msg.author?.global_name || msg.author?.username || "?",
          avatar: buildAvatar(msg.author),
        };
      }
      authorCount[aid].count++;
    }

    chEntry.messageCount++;
    if (!chEntry.lastActivity) chEntry.lastActivity = msg.timestamp;
  }
}

async function fetchMessagesFromForum(
  channelId: string,
  channelName: string,
  token: string,
  activity: ActivityEntry[],
  authorCount: Record<string, AuthorData>,
  chEntry: { messageCount: number; lastActivity: string | null }
) {
  // Busca threads ativas do fórum
  let threads: any[] = [];
  try {
    const active = await discordFetch(
      `/guilds/${getGuildId()}/threads/active`,
      token
    );
    threads = (active.threads as any[] || []).filter(
      (t: any) => t.parent_id === channelId
    );
  } catch { /* sem acesso ao endpoint de threads ativas */ }

  // Também busca threads arquivadas públicas
  try {
    const archived = await discordFetch(
      `/channels/${channelId}/threads/archived/public?limit=50`,
      token
    );
    const archivedThreads = (archived.threads as any[] || []);
    // Adiciona apenas as que ainda não estão na lista
    const existingIds = new Set(threads.map((t: any) => t.id));
    for (const t of archivedThreads) {
      if (!existingIds.has(t.id)) threads.push(t);
    }
  } catch { /* ignore */ }

  if (threads.length === 0) {
    console.warn(`Discord Forum ${channelId}: nenhuma thread encontrada`);
    return;
  }

  // Pega mensagens das primeiras 20 threads mais recentes
  const recentThreads = threads
    .sort((a: any, b: any) =>
      new Date(b.thread_metadata?.create_timestamp || 0).getTime() -
      new Date(a.thread_metadata?.create_timestamp || 0).getTime()
    )
    .slice(0, 20);

  await Promise.allSettled(
    recentThreads.map(async (thread: any) => {
      try {
        const msgs = await discordFetch(
          `/channels/${thread.id}/messages?limit=10`,
          token
        );

        for (const msg of msgs as any[]) {
          if (msg.type !== 0 && msg.type !== 19) continue;
          const content = extractMsgContent(msg);
          if (!content) continue;

          activity.push({
            id: msg.id,
            content,
            author: msg.author?.global_name || msg.author?.username || "?",
            authorAvatar: buildAvatar(msg.author),
            channelName,
            threadName: thread.name,
            timestamp: msg.timestamp,
          });

          const aid = msg.author?.id;
          if (aid) {
            if (!authorCount[aid]) {
              authorCount[aid] = {
                count: 0,
                displayName: msg.author?.global_name || msg.author?.username || "?",
                avatar: buildAvatar(msg.author),
              };
            }
            authorCount[aid].count++;
          }

          chEntry.messageCount++;
          if (!chEntry.lastActivity ||
              new Date(msg.timestamp) > new Date(chEntry.lastActivity)) {
            chEntry.lastActivity = msg.timestamp;
          }
        }
      } catch { /* thread sem acesso */ }
    })
  );
}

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
    const [guild, allChannels] = await Promise.all([
      discordFetch(`/guilds/${guildId}?with_counts=true`, token),
      discordFetch(`/guilds/${guildId}/channels`, token),
    ]);

    const iconUrl = guild.icon
      ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128`
      : null;

    const textChannels = (allChannels as any[])
      .filter((c) =>
        c.type === CHANNEL_TYPE_TEXT ||
        c.type === CHANNEL_TYPE_ANNOUNCEMENT ||
        c.type === CHANNEL_TYPE_FORUM ||
        c.type === CHANNEL_TYPE_MEDIA
      )
      .map((c) => ({
        id: c.id,
        name: c.name as string,
        type: c.type as number,
        messageCount: 0,
        lastActivity: null as string | null,
      }));

    const monitored = channelIds.length > 0
      ? channelIds
      : textChannels.slice(0, 5).map((c) => c.id);

    // Resolve canais monitorados que não apareceram no listing do guild
    const channelErrors: Record<string, string> = {};
    for (const channelId of monitored) {
      if (!textChannels.find((c) => c.id === channelId)) {
        try {
          const chInfo = await discordFetch(`/channels/${channelId}`, token);
          textChannels.push({
            id: channelId,
            name: chInfo.name || channelId,
            type: chInfo.type,
            messageCount: 0,
            lastActivity: null,
          });
        } catch (err) {
          channelErrors[channelId] = String(err);
          console.warn(`Discord: cannot access channel ${channelId}:`, err);
        }
      }
    }

    const recentActivity: ActivityEntry[] = [];
    const authorCount: Record<string, AuthorData> = {};

    await Promise.allSettled(
      monitored.map(async (channelId) => {
        if (channelErrors[channelId]) return;

        const ch = textChannels.find((c) => c.id === channelId);
        if (!ch) return;

        const chEntry = ch; // mesma referência

        try {
          if (ch.type === CHANNEL_TYPE_FORUM || ch.type === CHANNEL_TYPE_MEDIA) {
            // Canal de fórum — buscar via threads
            await fetchMessagesFromForum(
              channelId, ch.name, token, recentActivity, authorCount, chEntry
            );
          } else {
            // Canal de texto/announcement normal
            await fetchMessagesFromTextChannel(
              channelId, ch.name, token, recentActivity, authorCount, chEntry
            );
          }
        } catch (err) {
          console.warn(`Discord: failed channel ${channelId}:`, err);
        }
      })
    );

    // Ordena atividade mais recente primeiro
    recentActivity.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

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

    const dailyMap: Record<string, number> = {};
    for (const msg of recentActivity) {
      const day = msg.timestamp.slice(0, 10);
      dailyMap[day] = (dailyMap[day] || 0) + 1;
    }
    const dailyMessages = Object.entries(dailyMap)
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-7);

    const hasChannelErrors = Object.keys(channelErrors).length > 0;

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
      channelErrors: hasChannelErrors ? channelErrors : undefined,
      warning: hasChannelErrors
        ? `Bot sem acesso a ${Object.keys(channelErrors).length} canal(is). Adicione o bot nas permissões do canal no Discord.`
        : undefined,
    });
  } catch (error) {
    console.error("Discord stats error:", error);
    return NextResponse.json(
      { ...EMPTY, error: String(error) },
      { status: 200 }
    );
  }
}
