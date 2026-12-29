CREATE TABLE "lab_branding" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"accent" text,
	"phone" text,
	"address" text,
	"logo" "bytea",
	"logo_mime" text,
	"logo_version" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lab_branding" ADD CONSTRAINT "lab_branding_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;