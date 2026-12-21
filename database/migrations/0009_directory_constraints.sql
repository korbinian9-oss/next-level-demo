ALTER TABLE people
  ADD CONSTRAINT people_external_id_check CHECK (length(trim(external_id)) BETWEEN 1 AND 160),
  DROP CONSTRAINT people_login_name_check,
  ADD CONSTRAINT people_login_name_check CHECK (login_name <> 'leser' AND login_name ~ '^[a-z0-9._-]{1,100}$');
