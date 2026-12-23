CREATE TABLE "app"."log" (
	"seq" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "app"."log_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"t" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" text NOT NULL,
	"user_name" text NOT NULL,
	"action" text NOT NULL,
	"text" text NOT NULL,
	"id_mask" text,
	"id_hash" text,
	"file" jsonb,
	"alert" text
);
--> statement-breakpoint
CREATE TABLE "app"."usage" (
	"user_id" text NOT NULL,
	"hour" timestamp with time zone NOT NULL,
	"rows" integer NOT NULL,
	CONSTRAINT "usage_user_id_hour_pk" PRIMARY KEY("user_id","hour")
);
--> statement-breakpoint
ALTER TABLE "app"."usage" ADD CONSTRAINT "usage_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "log_t_index" ON "app"."log" USING btree ("t");--> statement-breakpoint
CREATE INDEX "log_user_id_t_index" ON "app"."log" USING btree ("user_id","t");