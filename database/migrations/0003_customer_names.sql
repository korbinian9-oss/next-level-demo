UPDATE customers AS c
SET name = names.new_name
FROM (VALUES
  ('10000000-0000-4000-8000-000000000001'::uuid, 'Demo-Kunde Nord', 'Kontor Nord'),
  ('10000000-0000-4000-8000-000000000002'::uuid, 'Demo-Kunde Süd', 'Kontor Süd'),
  ('10000000-0000-4000-8000-000000000003'::uuid, 'Demo-Kunde West', 'Kontor West')
) AS names(id, old_name, new_name)
WHERE c.id = names.id AND c.name = names.old_name;
