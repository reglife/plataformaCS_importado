-- Discord Automations: disparo de WhatsApp a partir de mensagens do Discord

CREATE TABLE IF NOT EXISTS "discord_automations" (
  "id"                TEXT NOT NULL PRIMARY KEY,
  "name"              TEXT NOT NULL,
  "channel_id"        TEXT NOT NULL,
  "channel_name"      TEXT,
  "is_active"         BOOLEAN NOT NULL DEFAULT true,
  "trigger_keyword"   TEXT,
  "whatsapp_template" TEXT NOT NULL,
  "last_message_id"   TEXT,
  "created_at"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "discord_automation_logs" (
  "id"               TEXT NOT NULL PRIMARY KEY,
  "automation_id"    TEXT NOT NULL,
  "discord_msg_id"   TEXT NOT NULL,
  "discord_author"   TEXT NOT NULL,
  "discord_content"  TEXT NOT NULL,
  "thread_name"      TEXT,
  "phone_extracted"  TEXT,
  "whatsapp_sent"    BOOLEAN NOT NULL DEFAULT false,
  "sent_at"          TIMESTAMP(3),
  "error"            TEXT,
  "created_at"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "discord_automation_logs_automation_id_fkey"
    FOREIGN KEY ("automation_id") REFERENCES "discord_automations"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "discord_automation_logs_automation_id_idx"
  ON "discord_automation_logs"("automation_id");
