-- Branding follows the same wall as every lab table: a lab sees and changes only its own row.
ALTER TABLE lab_branding ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY lab_isolation ON lab_branding TO labdost_app
  USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
--> statement-breakpoint
CREATE POLICY admin_all ON lab_branding TO labdost_admin USING (true) WITH CHECK (true);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON lab_branding TO labdost_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON lab_branding TO labdost_admin;
