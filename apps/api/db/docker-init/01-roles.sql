-- Runs once, the first time the local database container starts.
-- Three database logins, each with the least power it needs:
--   labdost_owner : owns the tables, runs migrations (never used by the running app)
--   labdost_app   : used by the LAB app; row-level security limits it to one lab per request
--   labdost_admin : used by the SUPERADMIN app only; its own policies let it see every lab
CREATE ROLE labdost_app   LOGIN PASSWORD 'app_dev_pw';
CREATE ROLE labdost_admin LOGIN PASSWORD 'admin_dev_pw';
CREATE DATABASE labdost_test OWNER labdost_owner;
