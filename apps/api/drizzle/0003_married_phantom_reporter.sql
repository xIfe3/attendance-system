CREATE TYPE "public"."account_status" AS ENUM('unclaimed', 'pending', 'active', 'rejected');--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "account_status" "account_status" DEFAULT 'active' NOT NULL;