CREATE TABLE customers (
  id uuid PRIMARY KEY,
  name text NOT NULL
);
--> statement-breakpoint
CREATE TABLE people (
  id uuid PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES customers(id),
  display_name text NOT NULL
);
--> statement-breakpoint
CREATE INDEX people_customer_idx ON people (customer_id);
