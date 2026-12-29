-- =====================================================================
-- Row-level security (RLS): the DATABASE keeps each lab's data separate.
--
-- How it works: at the start of every request the lab app runs
--   set_config('app.tenant_id', '<this lab id>', true)
-- inside a transaction. Every policy below compares rows to that value.
-- If nothing is set, app_current_tenant() is NULL and NO rows match:
-- forgetting to set it fails closed (shows nothing), never open.
--
-- Roles:  labdost_app   = lab app (limited by these policies)
--         labdost_admin = superadmin app (its own "see everything" policies)
--         labdost_owner = owns tables, runs migrations, never used by the apps
-- =====================================================================

CREATE OR REPLACE FUNCTION app_current_tenant() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.tenant_id', true), '')::uuid
$$;
--> statement-breakpoint

GRANT USAGE ON SCHEMA public TO labdost_app, labdost_admin;
--> statement-breakpoint

-- ---------------------------------------------------------------- lab tables
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['branches','roles','users','user_branches','sessions','audit_log',
                           'subscriptions','quota_accounts','quota_ledger','payment_receipts']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY lab_isolation ON %I TO labdost_app
                      USING (tenant_id = app_current_tenant())
                      WITH CHECK (tenant_id = app_current_tenant())', t);
    EXECUTE format('CREATE POLICY admin_all ON %I TO labdost_admin USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;
--> statement-breakpoint

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY lab_isolation ON tenants TO labdost_app
  USING (id = app_current_tenant()) WITH CHECK (id = app_current_tenant());
--> statement-breakpoint
CREATE POLICY admin_all ON tenants TO labdost_admin USING (true) WITH CHECK (true);
--> statement-breakpoint

-- Plans: a lab sees public plans, plus private plans it is on the list for.
ALTER TABLE plans ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY lab_visible_plans ON plans FOR SELECT TO labdost_app USING (
  visibility = 'public'
  OR (visibility = 'private' AND EXISTS (
        SELECT 1 FROM plan_access pa WHERE pa.plan_id = plans.id AND pa.tenant_id = app_current_tenant()))
);
--> statement-breakpoint
CREATE POLICY admin_all ON plans TO labdost_admin USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE plan_access ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY lab_own_access ON plan_access FOR SELECT TO labdost_app USING (tenant_id = app_current_tenant());
--> statement-breakpoint
CREATE POLICY admin_all ON plan_access TO labdost_admin USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE platform_admins ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY admin_all ON platform_admins TO labdost_admin USING (true) WITH CHECK (true);
--> statement-breakpoint
ALTER TABLE platform_sessions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY admin_all ON platform_sessions TO labdost_admin USING (true) WITH CHECK (true);
--> statement-breakpoint

-- ---------------------------------------------------------------- what each login may do
-- Lab app: normal access to its working tables...
GRANT SELECT, INSERT, UPDATE, DELETE ON branches, roles, users, user_branches, sessions TO labdost_app;
--> statement-breakpoint
GRANT SELECT, UPDATE ON tenants TO labdost_app;
--> statement-breakpoint
GRANT SELECT ON plans, plan_access TO labdost_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON payment_receipts TO labdost_app;
--> statement-breakpoint
-- ...money and history it may only READ (changes go through the functions below or the superadmin)...
GRANT SELECT ON subscriptions, quota_accounts, quota_ledger TO labdost_app;
--> statement-breakpoint
-- ...and the history log is append-only: no UPDATE, no DELETE, for anyone.
GRANT SELECT, INSERT ON audit_log TO labdost_app, labdost_admin;
--> statement-breakpoint
GRANT USAGE ON SEQUENCE audit_log_id_seq TO labdost_app, labdost_admin;
--> statement-breakpoint

-- Superadmin app: full access, except the two history tables stay append-only.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  platform_admins, platform_sessions, plans, plan_access, tenants, branches, roles, users, user_branches, sessions,
  subscriptions, quota_accounts, payment_receipts TO labdost_admin;
--> statement-breakpoint
GRANT SELECT, INSERT ON quota_ledger TO labdost_admin;
--> statement-breakpoint
GRANT USAGE ON SEQUENCE quota_ledger_id_seq TO labdost_admin;
--> statement-breakpoint

-- ---------------------------------------------------------------- narrow "locked doors"
-- SECURITY DEFINER = the function runs with the owner's rights, but does only
-- this one job. The lab app gets the key to these functions, not to the tables.

-- 1) Find a lab by its subdomain (before we know which lab the request is for).
CREATE OR REPLACE FUNCTION app_resolve_tenant(p_slug text)
RETURNS TABLE (id uuid, status tenant_status, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, t.status, t.name FROM tenants t WHERE t.slug = lower(p_slug)
$$;
--> statement-breakpoint

-- 2) Sign-up: create the lab row and its (empty) invoice pool.
CREATE OR REPLACE FUNCTION app_signup_lab(p_slug text, p_name text, p_phone text, p_city text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  IF p_slug !~ '^[a-z0-9]([a-z0-9-]{1,28}[a-z0-9])$' THEN
    RAISE EXCEPTION 'INVALID_SLUG';
  END IF;
  IF p_slug = ANY (ARRAY['www','admin','api','app','mail','help','support','status','static','cdn']) THEN
    RAISE EXCEPTION 'RESERVED_SLUG';
  END IF;
  INSERT INTO tenants (slug, name, phone, city) VALUES (p_slug, p_name, p_phone, p_city)
    RETURNING tenants.id INTO v_id;
  INSERT INTO quota_accounts (tenant_id, balance) VALUES (v_id, 0);
  RETURN v_id;
END $$;
--> statement-breakpoint

-- 3) Use one invoice from the pool (called when an invoice is created, Slice 2).
--    The row lock (FOR UPDATE) makes two receptionists queue up, so the last
--    unit can't be used twice. Allows a 5% grace below zero.
CREATE OR REPLACE FUNCTION app_consume_invoice(p_ref text, p_actor uuid)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tenant uuid := app_current_tenant();
  v_acc quota_accounts%ROWTYPE;
  v_grace integer;
BEGIN
  IF v_tenant IS NULL THEN RAISE EXCEPTION 'NO_TENANT'; END IF;
  SELECT * INTO v_acc FROM quota_accounts WHERE tenant_id = v_tenant FOR UPDATE;
  IF v_acc.expires_at IS NULL OR v_acc.expires_at <= now() THEN
    RAISE EXCEPTION 'SUBSCRIPTION_INACTIVE';
  END IF;
  SELECT coalesce(ceil((s.plan->>'invoicesPerMonth')::numeric * 0.05), 0) INTO v_grace
    FROM subscriptions s
   WHERE s.tenant_id = v_tenant AND s.status = 'active' AND now() >= s.starts_at AND now() < s.ends_at
   ORDER BY s.starts_at DESC LIMIT 1;
  IF v_acc.balance - 1 < -coalesce(v_grace, 0) THEN
    RAISE EXCEPTION 'QUOTA_EXHAUSTED';
  END IF;
  UPDATE quota_accounts SET balance = balance - 1 WHERE tenant_id = v_tenant;
  INSERT INTO quota_ledger (tenant_id, kind, delta, balance_after, ref_id, actor_type, actor_id)
    VALUES (v_tenant, 'invoice', -1, v_acc.balance - 1, p_ref, 'user', p_actor);
  RETURN v_acc.balance - 1;
END $$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION app_resolve_tenant(text), app_signup_lab(text,text,text,text),
  app_consume_invoice(text,uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_resolve_tenant(text), app_signup_lab(text,text,text,text),
  app_consume_invoice(text,uuid) TO labdost_app;
