ALTER TABLE people ADD COLUMN role text NOT NULL DEFAULT 'team_member', ADD COLUMN capacity_minutes integer NOT NULL DEFAULT 480,
 ADD CONSTRAINT people_role_check CHECK (role IN ('project_manager','team_member')),
 ADD CONSTRAINT people_capacity_check CHECK (capacity_minutes BETWEEN 1 AND 1440),
 ADD CONSTRAINT people_customer_id_key UNIQUE (customer_id,id);
--> statement-breakpoint
UPDATE people SET role = 'project_manager' WHERE id = '20000000-0000-4000-8000-000000000001' AND customer_id = '10000000-0000-4000-8000-000000000001';
--> statement-breakpoint
CREATE TABLE planning_state (
 customer_id uuid PRIMARY KEY REFERENCES customers(id), revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0), previous jsonb
);
--> statement-breakpoint
CREATE TABLE tasks (
 id uuid PRIMARY KEY, customer_id uuid NOT NULL REFERENCES customers(id), title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 180),
 duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 1 AND 1440), priority text NOT NULL CHECK (priority IN ('high','medium','low')),
 due_at timestamp, status text NOT NULL CHECK (status IN ('open','proposed','scheduled','in_progress','done')),
 CONSTRAINT tasks_customer_id_key UNIQUE (customer_id,id)
);
CREATE INDEX tasks_customer_idx ON tasks(customer_id);
--> statement-breakpoint
CREATE TABLE availability_rules (
 id uuid PRIMARY KEY, customer_id uuid NOT NULL REFERENCES customers(id), person_id uuid NOT NULL, weekday integer NOT NULL CHECK (weekday BETWEEN 1 AND 7),
 start_time text NOT NULL CHECK (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
 end_time text NOT NULL CHECK (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'), CHECK (start_time < end_time),
 CONSTRAINT rules_person_weekday_key UNIQUE(customer_id,person_id,weekday), FOREIGN KEY(customer_id,person_id) REFERENCES people(customer_id,id)
);
--> statement-breakpoint
CREATE TABLE availability_exceptions (
 id uuid PRIMARY KEY, customer_id uuid NOT NULL REFERENCES customers(id), person_id uuid NOT NULL, date date NOT NULL,
 start_time text, end_time text,
 CHECK ((start_time IS NULL AND end_time IS NULL) OR (start_time IS NOT NULL AND end_time IS NOT NULL AND start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND start_time < end_time)),
 CONSTRAINT exceptions_person_date_key UNIQUE(customer_id,person_id,date), FOREIGN KEY(customer_id,person_id) REFERENCES people(customer_id,id)
);
--> statement-breakpoint
CREATE TABLE task_assignments (
 id uuid PRIMARY KEY, customer_id uuid NOT NULL REFERENCES customers(id), task_id uuid NOT NULL, person_id uuid NOT NULL,
 start_at timestamp NOT NULL, end_at timestamp NOT NULL, CHECK (start_at < end_at), state text NOT NULL CHECK (state IN ('proposed','confirmed')),
 is_locked boolean NOT NULL, reason text NOT NULL, alternative_person_id uuid, alternative_start_at timestamp, alternative_end_at timestamp,
 CHECK ((alternative_person_id IS NULL AND alternative_start_at IS NULL AND alternative_end_at IS NULL) OR (alternative_person_id IS NOT NULL AND alternative_start_at IS NOT NULL AND alternative_end_at IS NOT NULL AND alternative_start_at < alternative_end_at)),
 CONSTRAINT assignment_task_key UNIQUE(customer_id,task_id), FOREIGN KEY(customer_id,person_id) REFERENCES people(customer_id,id),
 FOREIGN KEY(customer_id,task_id) REFERENCES tasks(customer_id,id), FOREIGN KEY(customer_id,alternative_person_id) REFERENCES people(customer_id,id)
);
--> statement-breakpoint
CREATE TABLE unplanned_tasks (
 id uuid PRIMARY KEY, customer_id uuid NOT NULL REFERENCES customers(id), task_id uuid NOT NULL, reason text NOT NULL,
 CONSTRAINT unplanned_task_key UNIQUE(customer_id,task_id), FOREIGN KEY(customer_id,task_id) REFERENCES tasks(customer_id,id)
);
