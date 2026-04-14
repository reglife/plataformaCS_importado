import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * Webhook endpoint for receiving incoming WhatsApp messages via Clint.
 *
 * Configure this URL in your Clint dashboard:
 *   POST https://your-domain.com/api/webhooks/whatsapp
 *
 * Expected payload from Clint (based on their webhook format):
 * {
 *   "event": "message.received",
 *   "data": {
 *     "id": "message-uuid",
 *     "chat_id": "chat-uuid",
 *     "channel_account_id": "channel-uuid",
 *     "contact_id": "contact-uuid",
 *     "content": "message text",
 *     "type": "text" | "image" | "document" | "audio",
 *     "created_at": "2026-04-13T10:00:00Z"
 *   }
 * }
 */

const WEBHOOK_SECRET = process.env.CLINT_WEBHOOK_SECRET || "";

export async function POST(req: NextRequest) {
  try {
    // Verify webhook secret if configured
    if (WEBHOOK_SECRET) {
      const signature = req.headers.get("x-webhook-secret") ||
                        req.headers.get("x-clint-signature") || "";
      if (signature !== WEBHOOK_SECRET) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    const payload = await req.json();
    const event = payload.event || payload.type;
    const data = payload.data || payload;

    if (event === "message.received" || event === "message_received") {
      const contactId = data.contact_id || data.contactId;
      const content = data.content || data.message || data.text || "";
      const messageType = data.type || "text";
      const clintChatId = data.chat_id || data.chatId;
      const clintMessageId = data.id || data.messageId;

      // Find student by Clint contact ID
      const student = await prisma.student.findFirst({
        where: { clintContactId: contactId },
      });

      if (student) {
        // Save incoming message
        await prisma.message.create({
          data: {
            studentId: student.id,
            content,
            type: messageType.toUpperCase() as "TEXT" | "IMAGE" | "DOCUMENT" | "AUDIO",
            direction: "INBOUND",
            clintChatId,
            clintMessageId,
          },
        });

        // Record touchpoint
        await prisma.touchpoint.create({
          data: {
            studentId: student.id,
            channel: "WHATSAPP",
            direction: "INBOUND",
            summary: content.substring(0, 200),
          },
        });

        // Create notification for the assigned CSM
        if (student.csMemberId) {
          await prisma.notification.create({
            data: {
              csMemberId: student.csMemberId,
              type: "INCOMING_MESSAGE",
              title: `Nova mensagem de ${student.name}`,
              message: content.substring(0, 100),
              studentId: student.id,
            },
          });
        }

        return NextResponse.json({ success: true, studentId: student.id });
      }

      // Contact not linked - log for manual review
      console.warn(`Incoming WhatsApp from unknown contact: ${contactId}`);
      return NextResponse.json({ success: true, matched: false });
    }

    // Handle other events (delivery status, read receipts, etc.)
    if (event === "message.delivered" || event === "message.read") {
      // Could update message status in the future
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: true, event: "unhandled" });
  } catch (error) {
    console.error("Webhook error:", error);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}

// Health check for webhook verification
export async function GET() {
  return NextResponse.json({ status: "ok", service: "reglife-cs-whatsapp-webhook" });
}
