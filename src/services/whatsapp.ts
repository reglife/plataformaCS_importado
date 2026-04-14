const API_URL = process.env.CLINT_API_URL || "https://api.clint.digital";
const API_TOKEN = process.env.CLINT_API_TOKEN || "";
const CHANNEL_ACCOUNT_ID = process.env.CLINT_CHANNEL_ACCOUNT_ID || "";

async function clintV2Fetch(path: string, options?: RequestInit) {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "api-token": API_TOKEN,
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  if (!res.ok) {
    const error = await res.text().catch(() => "Unknown error");
    throw new Error(`Clint WhatsApp API error ${res.status}: ${error}`);
  }

  return res.json();
}

// ==================== CHANNEL ACCOUNTS ====================

export async function getChannelAccounts() {
  return clintV2Fetch("/v2/channel-accounts");
}

export async function getChannelAccount(id: string) {
  return clintV2Fetch(`/v2/channel-accounts/${id}`);
}

// ==================== TEMPLATES ====================

export async function getMessageTemplates(params?: {
  limit?: number;
  offset?: number;
}) {
  const query = new URLSearchParams();
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.offset) query.set("offset", String(params.offset));

  return clintV2Fetch(`/v2/message-templates?${query.toString()}`);
}

// ==================== CHATS ====================

export async function getChatsByContact(contactId: string) {
  return clintV2Fetch(`/v2/chats/contact/${contactId}`);
}

export async function getChatsByChannel(channelAccountId?: string) {
  const id = channelAccountId || CHANNEL_ACCOUNT_ID;
  return clintV2Fetch(`/v2/chats/channel-account/${id}`);
}

export async function getChat(chatId: string) {
  return clintV2Fetch(`/v2/chats/${chatId}`);
}

// ==================== MESSAGES ====================

export async function getMessagesByChat(chatId: string) {
  return clintV2Fetch(`/v2/messages/chat/${chatId}`);
}

export async function sendTextMessage(data: {
  contactId: string;
  message: string;
  chatId?: string;
  channelAccountId?: string;
}) {
  return clintV2Fetch("/v2/messages/send-text", {
    method: "POST",
    body: JSON.stringify({
      channel_account_id: data.channelAccountId || CHANNEL_ACCOUNT_ID,
      contact_id: data.contactId,
      message: data.message,
      ...(data.chatId && { chat_id: data.chatId }),
    }),
  });
}

export async function sendImageMessage(data: {
  contactId: string;
  imageUrl: string;
  caption?: string;
  chatId?: string;
  channelAccountId?: string;
}) {
  return clintV2Fetch("/v2/messages/send-image", {
    method: "POST",
    body: JSON.stringify({
      channel_account_id: data.channelAccountId || CHANNEL_ACCOUNT_ID,
      contact_id: data.contactId,
      image_url: data.imageUrl,
      ...(data.caption && { caption: data.caption }),
      ...(data.chatId && { chat_id: data.chatId }),
    }),
  });
}

export async function sendDocumentMessage(data: {
  contactId: string;
  documentUrl: string;
  filename?: string;
  chatId?: string;
  channelAccountId?: string;
}) {
  return clintV2Fetch("/v2/messages/send-document", {
    method: "POST",
    body: JSON.stringify({
      channel_account_id: data.channelAccountId || CHANNEL_ACCOUNT_ID,
      contact_id: data.contactId,
      document_url: data.documentUrl,
      ...(data.filename && { filename: data.filename }),
      ...(data.chatId && { chat_id: data.chatId }),
    }),
  });
}

export async function sendTemplateMessage(data: {
  contactId: string;
  templateId: string;
  parameters?: Record<string, string>;
  chatId?: string;
  channelAccountId?: string;
}) {
  return clintV2Fetch("/v2/messages/send-template", {
    method: "POST",
    body: JSON.stringify({
      channel_account_id: data.channelAccountId || CHANNEL_ACCOUNT_ID,
      contact_id: data.contactId,
      template_id: data.templateId,
      ...(data.parameters && { parameters: data.parameters }),
      ...(data.chatId && { chat_id: data.chatId }),
    }),
  });
}
