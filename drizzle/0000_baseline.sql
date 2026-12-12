CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v4() NOT NULL,
	"name" varchar(255) NOT NULL,
	"start_work_time" varchar(255),
	"start_event_time" varchar(255),
	"end_event_time" varchar(255),
	"end_work_time" varchar(255),
	"locations" varchar(255),
	"responsible" uuid,
	"type" integer DEFAULT 0,
	"sought_workers" integer DEFAULT 0,
	"date" date DEFAULT now(),
	"notes" text,
	"workers" uuid[] DEFAULT ARRAY[]::uuid[],
	"reserves" uuid[] DEFAULT ARRAY[]::uuid[],
	"payment" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "events_payment_check" CHECK (payment >= 0)
);
--> statement-breakpoint
CREATE TABLE "items" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar NOT NULL,
	"price" integer NOT NULL,
	"type" integer NOT NULL,
	"price_l2" integer DEFAULT 1000 NOT NULL,
	CONSTRAINT "items_check" CHECK ((price_l2 > 0) AND (price_l2 >= price)),
	CONSTRAINT "items_price_check" CHECK (price > 0)
);
--> statement-breakpoint
CREATE TABLE "logs" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v4() NOT NULL,
	"user_id" uuid NOT NULL,
	"admin_id" uuid NOT NULL,
	"type" text,
	"value" text,
	"time" date DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "picklist_items" (
	"event_id" uuid NOT NULL,
	"item_id" integer NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "picklist_items_count_check" CHECK (count > 0)
);
--> statement-breakpoint
CREATE TABLE "picklist_reports" (
	"event_id" uuid NOT NULL,
	"item_id" integer NOT NULL,
	"out_count" integer NOT NULL,
	"in_count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "streck" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v4() NOT NULL,
	"user_id" uuid NOT NULL,
	"time" date DEFAULT now(),
	"num_streck" integer,
	"amount" integer
);
--> statement-breakpoint
CREATE TABLE "time_reports" (
	"event_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"start_time" char(5),
	"end_time" char(5)
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v4() NOT NULL,
	"name" varchar(255) NOT NULL,
	"email" text NOT NULL,
	"password" text NOT NULL,
	"image_nice_url" varchar(255) DEFAULT '',
	"image_chaotic_url" varchar(255) DEFAULT '',
	"likes" varchar(255) DEFAULT '',
	"dislikes" varchar(255) DEFAULT '',
	"balance" integer DEFAULT 0 NOT NULL,
	"role" varchar(255) DEFAULT 'Killing',
	"is_admin" boolean DEFAULT false NOT NULL,
	"title" varchar(255) DEFAULT '',
	"nickname" varchar(255) DEFAULT '',
	"priority" integer DEFAULT 10,
	"food_pref" text,
	CONSTRAINT "users_email_key" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "picklist_items" ADD CONSTRAINT "picklist_items_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "picklist_items" ADD CONSTRAINT "picklist_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "picklist_reports" ADD CONSTRAINT "picklist_reports_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "picklist_reports" ADD CONSTRAINT "picklist_reports_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_reports" ADD CONSTRAINT "time_reports_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_reports" ADD CONSTRAINT "time_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
