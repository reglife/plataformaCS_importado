/**
 * Evolution API v2 — WhatsApp integration service
 *
 * Instance: "Manager - Romulo"
 * Base URL: https://evolution.reglife.com.br
 */

function getBaseUrl() {
  return process.env.EVOLUTION_API_URL || "https://evolution.reglife.com.br";
}
function getApiKey() {
  return process.env.EVOLUTION_API_KEY || "";
}
function getInstanceName() {
  return process.env.EVOLUTION_INSTANCE_NAME || "Manager - Romulo";
}

async function evolutionFetch(path: string, options?: RequestInit) {
  const url = `${getBaseUrl()}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      apikey: getApiKey(),
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Evolution API ${res.status}: ${text.slice(0, 200)}`);
  }
  return res.json();
}

function instancePath(endpoint: string) {
  return `${endpoint}/${encodeURIComponent(getInstanceName())}`;
}

// ==================== INSTANCE ====================

export async function getConnectionState() {
  return evolutionFetch(instancePath("/instance/connectionState"));
}

export async function getInstanceInfo() {
  const instances = await evolutionFetch(
    `/instance/fetchInstances?instanceId=${process.env.EVOLUTION_INSTANCE_ID || ""}`
  );
  return instances?.[0] || null;
}

// ==================== CHATS ====================

export interface EvolutionChat {
  id: string;
  remoteJid: string;
  pushName: string | null;
  profilePicUrl: string | null;
  updatedAt: string;
  lastMessage: {
    key: { fromMe: boolean; remoteJid: string };
    pushName: string | null;
    messageType: string;
    message: Record<string, unknown>;
    messageTimestamp: number;
  } | null;
  unreadCount: number | null;
}

export async function findChats(): Promise<EvolutionChat[]> {
  return evolutionFetch(instancePath("/chat/findChats"), {
    method: "POST",
    body: JSON.stringify({}),
  });
}

// ==================== MESSAGES ====================

export interface EvolutionMessage {
  id: string;
  key: {
    id: string;
    fromMe: boolean;
    remoteJid: string;
    participant?: string;
  };
  pushName: string | null;
  messageType: string;
  message: Record<string, unknown>;
  messageTimestamp: number;
  source: string;
  contextInfo?: Record<string, unknown> | null;
  MessageUpdate?: { status: string }[];
}

export interface FindMessagesResponse {
  messages: {
    total: number;
    pages: number;
    currentPage: number;
    records: EvolutionMessage[];
  };
}

export async function findMessages(
  remoteJid: string,
  page = 1,
  limit = 50
): Promise<FindMessagesResponse> {
  return evolutionFetch(instancePath("/chat/findMessages"), {
    method: "POST",
    body: JSON.stringify({
      where: { key: { remoteJid } },
      page,
      limit,
    }),
  });
}

// ==================== SEND ====================

export async function sendText(number: string, text: string) {
  return evolutionFetch(instancePath("/message/sendText"), {
    method: "POST",
    body: JSON.stringify({
      number: number.replace(/\D/g, ""),
      text,
      delay: 1200,
      linkPreview: true,
    }),
  });
}

export async function sendMedia(
  number: string,
  mediaUrl: string,
  caption: string,
  mediatype: "image" | "video" | "document" = "image",
  fileName?: string,
  mimetype?: string
) {
  return evolutionFetch(instancePath("/message/sendMedia"), {
    method: "POST",
    body: JSON.stringify({
      number: number.replace(/\D/g, ""),
      mediatype,
      mimetype: mimetype || (mediatype === "image" ? "image/png" : "application/octet-stream"),
      caption,
      media: mediaUrl,
      fileName: fileName || "file",
      delay: 1200,
    }),
  });
}

// ==================== CONTACTS ====================

export async function findContacts(search?: string) {
  const body = search
    ? { where: { pushName: { contains: search } } }
    : {};
  return evolutionFetch(instancePath("/chat/findContacts"), {
    method: "POST",
    body: JSON.stringify(body),
  });
}

// ==================== PRESENCE ====================

export async function sendPresence(remoteJid: string, presence: "composing" | "paused" = "composing") {
  return evolutionFetch(instancePath("/chat/sendPresence"), {
    method: "POST",
    body: JSON.stringify({ remoteJid, presence }),
  });
}

export async function markAsRead(remoteJid: string, messageIds: string[]) {
  return evolutionFetch(instancePath("/chat/markMessageAsRead"), {
    method: "PUT",
    body: JSON.stringify({
      readMessages: messageIds.map((id) => ({
        remoteJid,
        fromMe: false,
        id,
      })),
    }),
  });
}

// ==================== HELPERS ====================

/** Extract text content from message object */
export function extractMessageText(message: Record<string, unknown>): string {
  if (typeof message.conversation === "string") return message.conversation;
  if (message.extendedTextMessage && typeof (message.extendedTextMessage as Record<string, unknown>).text === "string") {
    return (message.extendedTextMessage as Record<string, unknown>).text as string;
  }
  if (message.imageMessage && typeof (message.imageMessage as Record<string, unknown>).caption === "string") {
    return `[Imagem] ${(message.imageMessage as Record<string, unknown>).caption}`;
  }
  if (message.videoMessage && typeof (message.videoMessage as Record<string, unknown>).caption === "string") {
    return `[Video] ${(message.videoMessage as Record<string, unknown>).caption}`;
  }
  if (message.documentMessage) return `[Documento] ${(message.documentMessage as Record<string, unknown>).fileName || "arquivo"}`;
  if (message.audioMessage) return "[Audio]";
  if (message.stickerMessage) return "[Sticker]";
  if (message.contactMessage) return `[Contato] ${(message.contactMessage as Record<string, unknown>).displayName || ""}`;
  if (message.locationMessage) return "[Localizacao]";
  if (message.reactionMessage) return `${(message.reactionMessage as Record<string, unknown>).text || ""}`;
  return `[${Object.keys(message).filter((k) => k !== "messageContextInfo").join(", ")}]`;
}

/** Format JID to phone number */
export function jidToPhone(jid: string): string {
  return jid.replace(/@.*$/, "");
}

/** Format phone number for display (Brazilian format) */
export function formatPhoneDisplay(jid: string): string {
  const num = jidToPhone(jid);
  if (num.length === 13) {
    // +55 19 99837-1312
    return `+${num.slice(0, 2)} ${num.slice(2, 4)} ${num.slice(4, 9)}-${num.slice(9)}`;
  }
  return num;
}

export function validateEvolutionCredentials() {
  const apiKey = getApiKey();
  const instanceName = getInstanceName();
  if (!apiKey) return { valid: false, error: "EVOLUTION_API_KEY nao configurado" };
  if (!instanceName) return { valid: false, error: "EVOLUTION_INSTANCE_NAME nao configurado" };
  return { valid: true, error: null };
}
