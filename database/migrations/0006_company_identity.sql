ALTER TABLE people
  ADD COLUMN external_id text NOT NULL DEFAULT gen_random_uuid()::text,
  ADD COLUMN login_name text,
  ADD CONSTRAINT people_customer_external_id_key UNIQUE (customer_id, external_id),
  ADD CONSTRAINT people_login_name_check CHECK (login_name <> 'leser');
--> statement-breakpoint
CREATE UNIQUE INDEX people_customer_login_name_key
  ON people (customer_id, (coalesce(login_name, 'person-' || id::text)));
--> statement-breakpoint
UPDATE customers AS c
SET name = names.new_name
FROM (VALUES
  ('10000000-0000-4000-8000-000000000001'::uuid, 'Demo-Kunde Nord', 'Kontor Nord', 'Formwerk Studio GmbH'),
  ('10000000-0000-4000-8000-000000000002'::uuid, 'Demo-Kunde Süd', 'Kontor Süd', 'Lumen Werk GmbH'),
  ('10000000-0000-4000-8000-000000000003'::uuid, 'Demo-Kunde West', 'Kontor West', 'Brückner Service GmbH')
) AS names(id, original_name, old_name, new_name)
WHERE c.id = names.id AND c.name IN (names.original_name, names.old_name);
--> statement-breakpoint
UPDATE people AS p
SET display_name = CASE WHEN p.display_name = names.old_name THEN names.new_name ELSE p.display_name END,
    external_id = 'demo-' || p.id::text,
    login_name = names.login_name
FROM (VALUES
  (1, 1, 'Alva Nordlicht', 'Mara Feld', 'mara.feld'),
  (2, 1, 'Finn Fjord', 'Lea Sommer', 'lea.sommer'),
  (3, 1, 'Juna Seewind', 'Aylin Kaya', 'aylin.kaya'),
  (4, 1, 'Mika Eisblau', 'Timo Brandt', 'timo.brandt'),
  (5, 2, 'Elio Sonnenfels', 'Sofia Albrecht', 'sofia.albrecht'),
  (6, 2, 'Lina Bergrot', 'Deniz Öztürk', 'deniz.oeztuerk'),
  (7, 2, 'Toni Talblick', 'Katrin Vogt', 'katrin.vogt'),
  (8, 2, 'Jonas Höhenweg', 'Jan Reuter', 'jan.reuter'),
  (9, 3, 'Nico Westwind', 'Nina Hartmann', 'nina.hartmann')
) AS names(person_number, customer_number, old_name, new_name, login_name)
WHERE p.id = ('20000000-0000-4000-8000-' || lpad(names.person_number::text, 12, '0'))::uuid
  AND p.customer_id = ('10000000-0000-4000-8000-' || lpad(names.customer_number::text, 12, '0'))::uuid;
