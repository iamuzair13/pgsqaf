-- SAP identity snapshot on users.
-- Populated at sign-in from empinfoSet so the portal can still render the
-- user's university record when the live SAP lookup misses or is down.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS sap_emp_no            varchar(50),
  ADD COLUMN IF NOT EXISTS sap_designation       varchar(255),
  ADD COLUMN IF NOT EXISTS sap_department        varchar(255),
  ADD COLUMN IF NOT EXISTS sap_faculty           varchar(255),
  ADD COLUMN IF NOT EXISTS sap_campus            varchar(255),
  ADD COLUMN IF NOT EXISTS sap_mobile            varchar(50),
  ADD COLUMN IF NOT EXISTS sap_employment_status varchar(50),
  ADD COLUMN IF NOT EXISTS sap_synced_at         timestamptz;
