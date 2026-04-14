-- CreateEnum
CREATE TYPE "CsRole" AS ENUM ('LEADER', 'CS');
CREATE TYPE "StudentStatus" AS ENUM ('ACTIVE', 'AT_RISK', 'INACTIVE', 'CHURNED', 'GRADUATED');
CREATE TYPE "StudentSegment" AS ENUM ('ONBOARDING', 'ADOPTING', 'ENGAGED', 'POWER_USER', 'AT_RISK');
CREATE TYPE "SuccessCategory" AS ENUM ('FIRST_SALE', 'REVENUE_MILESTONE', 'CAREER_CHANGE', 'CERTIFICATION', 'TESTIMONIAL', 'OTHER');
CREATE TYPE "SuccessCaseStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PUBLISHED');
CREATE TYPE "TaskType" AS ENUM ('FOLLOW_UP', 'ONBOARDING_CALL', 'CHECK_IN', 'RECOVERY', 'SUCCESS_CASE', 'GENERAL');
CREATE TYPE "TaskPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');
CREATE TYPE "TaskStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
CREATE TYPE "TouchpointChannel" AS ENUM ('WHATSAPP', 'EMAIL', 'CALL', 'PLATFORM', 'MEETING');
CREATE TYPE "TouchpointDirection" AS ENUM ('INBOUND', 'OUTBOUND');
CREATE TYPE "MessageType" AS ENUM ('TEXT', 'IMAGE', 'DOCUMENT', 'AUDIO', 'TEMPLATE');
CREATE TYPE "NotificationType" AS ENUM ('HEALTH_ALERT', 'INCOMING_MESSAGE', 'TASK_ASSIGNED', 'SUCCESS_ALERT', 'SYSTEM');

-- CreateTable: cs_members
CREATE TABLE "cs_members" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "CsRole" NOT NULL DEFAULT 'CS',
    "avatarUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "maxStudents" INTEGER NOT NULL DEFAULT 1000,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "cs_members_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "cs_members_email_key" ON "cs_members"("email");

-- CreateTable: students
CREATE TABLE "students" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "document" TEXT,
    "curseduca_id" TEXT,
    "clint_contact_id" TEXT,
    "healthScore" INTEGER NOT NULL DEFAULT 50,
    "status" "StudentStatus" NOT NULL DEFAULT 'ACTIVE',
    "segment" "StudentSegment" NOT NULL DEFAULT 'ONBOARDING',
    "enrollmentDate" TIMESTAMP(3),
    "lastAccessAt" TIMESTAMP(3),
    "progressPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cs_member_id" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "students_email_key" ON "students"("email");
CREATE UNIQUE INDEX "students_curseduca_id_key" ON "students"("curseduca_id");
CREATE UNIQUE INDEX "students_clint_contact_id_key" ON "students"("clint_contact_id");
CREATE INDEX "students_cs_member_id_idx" ON "students"("cs_member_id");
CREATE INDEX "students_healthScore_idx" ON "students"("healthScore");
CREATE INDEX "students_status_idx" ON "students"("status");

-- CreateTable: enrollments
CREATE TABLE "enrollments" (
    "id" TEXT NOT NULL,
    "curseduca_enroll_id" TEXT,
    "student_id" TEXT NOT NULL,
    "contentName" TEXT NOT NULL,
    "contentId" TEXT,
    "progress" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "situation" TEXT,
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    CONSTRAINT "enrollments_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "enrollments_curseduca_enroll_id_key" ON "enrollments"("curseduca_enroll_id");
CREATE INDEX "enrollments_student_id_idx" ON "enrollments"("student_id");

-- CreateTable: tags
CREATE TABLE "tags" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#6366f1',
    CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "tags_name_key" ON "tags"("name");

-- CreateTable: student_tags
CREATE TABLE "student_tags" (
    "student_id" TEXT NOT NULL,
    "tag_id" TEXT NOT NULL,
    CONSTRAINT "student_tags_pkey" PRIMARY KEY ("student_id","tag_id")
);

-- CreateTable: student_notes
CREATE TABLE "student_notes" (
    "id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "cs_member_id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "student_notes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "student_notes_student_id_idx" ON "student_notes"("student_id");

-- CreateTable: success_cases
CREATE TABLE "success_cases" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" "SuccessCategory" NOT NULL,
    "resultValue" TEXT,
    "evidenceUrl" TEXT,
    "status" "SuccessCaseStatus" NOT NULL DEFAULT 'DRAFT',
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "success_cases_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "success_cases_student_id_key" ON "success_cases"("student_id");

-- CreateTable: tasks
CREATE TABLE "tasks" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "type" "TaskType" NOT NULL,
    "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "TaskStatus" NOT NULL DEFAULT 'PENDING',
    "dueDate" TIMESTAMP(3),
    "cs_member_id" TEXT NOT NULL,
    "student_id" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "tasks_cs_member_id_status_idx" ON "tasks"("cs_member_id", "status");
CREATE INDEX "tasks_dueDate_idx" ON "tasks"("dueDate");

-- CreateTable: touchpoints
CREATE TABLE "touchpoints" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "channel" "TouchpointChannel" NOT NULL,
    "direction" "TouchpointDirection" NOT NULL,
    "summary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "touchpoints_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "touchpoints_student_id_idx" ON "touchpoints"("student_id");

-- CreateTable: messages
CREATE TABLE "messages" (
    "id" TEXT NOT NULL,
    "clint_chat_id" TEXT,
    "clint_message_id" TEXT,
    "student_id" TEXT NOT NULL,
    "cs_member_id" TEXT,
    "content" TEXT NOT NULL,
    "type" "MessageType" NOT NULL DEFAULT 'TEXT',
    "direction" "TouchpointDirection" NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "messages_student_id_idx" ON "messages"("student_id");
CREATE INDEX "messages_clint_chat_id_idx" ON "messages"("clint_chat_id");

-- CreateTable: notifications
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "cs_member_id" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "student_id" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "notifications_cs_member_id_readAt_idx" ON "notifications"("cs_member_id", "readAt");

-- AddForeignKey constraints
ALTER TABLE "students" ADD CONSTRAINT "students_cs_member_id_fkey" FOREIGN KEY ("cs_member_id") REFERENCES "cs_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_tags" ADD CONSTRAINT "student_tags_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_tags" ADD CONSTRAINT "student_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_notes" ADD CONSTRAINT "student_notes_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_notes" ADD CONSTRAINT "student_notes_cs_member_id_fkey" FOREIGN KEY ("cs_member_id") REFERENCES "cs_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "success_cases" ADD CONSTRAINT "success_cases_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_cs_member_id_fkey" FOREIGN KEY ("cs_member_id") REFERENCES "cs_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "touchpoints" ADD CONSTRAINT "touchpoints_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "messages" ADD CONSTRAINT "messages_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "messages" ADD CONSTRAINT "messages_cs_member_id_fkey" FOREIGN KEY ("cs_member_id") REFERENCES "cs_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_cs_member_id_fkey" FOREIGN KEY ("cs_member_id") REFERENCES "cs_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE SET NULL ON UPDATE CASCADE;
