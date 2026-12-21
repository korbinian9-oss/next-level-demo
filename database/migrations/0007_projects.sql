CREATE TABLE projects (
  id uuid PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES customers(id),
  name text NOT NULL CONSTRAINT projects_name_check CHECK (length(trim(name)) BETWEEN 1 AND 180),
  CONSTRAINT projects_customer_id_key UNIQUE (customer_id, id)
);
--> statement-breakpoint
CREATE TABLE project_members (
  customer_id uuid NOT NULL,
  project_id uuid NOT NULL,
  person_id uuid NOT NULL,
  PRIMARY KEY (customer_id, project_id, person_id),
  CONSTRAINT project_members_project_fk FOREIGN KEY (customer_id, project_id)
    REFERENCES projects(customer_id, id) ON DELETE CASCADE,
  CONSTRAINT project_members_person_fk FOREIGN KEY (customer_id, person_id)
    REFERENCES people(customer_id, id)
);
--> statement-breakpoint
ALTER TABLE tasks
  ADD COLUMN project_id uuid,
  ADD CONSTRAINT tasks_project_fk FOREIGN KEY (customer_id, project_id)
    REFERENCES projects(customer_id, id),
  ADD CONSTRAINT tasks_customer_project_id_key UNIQUE (customer_id, project_id, id);
--> statement-breakpoint
CREATE TABLE task_dependencies (
  customer_id uuid NOT NULL,
  project_id uuid NOT NULL,
  task_id uuid NOT NULL,
  predecessor_id uuid NOT NULL,
  PRIMARY KEY (customer_id, task_id, predecessor_id),
  CONSTRAINT task_dependencies_distinct_check CHECK (task_id <> predecessor_id),
  CONSTRAINT task_dependencies_task_fk FOREIGN KEY (customer_id, project_id, task_id)
    REFERENCES tasks(customer_id, project_id, id) ON DELETE CASCADE,
  CONSTRAINT task_dependencies_predecessor_fk FOREIGN KEY (customer_id, project_id, predecessor_id)
    REFERENCES tasks(customer_id, project_id, id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX task_dependencies_predecessor_idx ON task_dependencies(customer_id, predecessor_id);
