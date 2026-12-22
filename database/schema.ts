import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { type Slot, maxTaskMinutes } from '../shared/planning.ts';

export const customers = pgTable('customers', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
});

export const people = pgTable(
  'people',
  {
    id: uuid('id').primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    displayName: text('display_name').notNull(),
    externalId: text('external_id')
      .notNull()
      .default(sql`gen_random_uuid()::text`),
    loginName: text('login_name'),
    role: text('role', { enum: ['project_manager', 'team_member'] })
      .notNull()
      .default('team_member'),
    capacityMinutes: integer('capacity_minutes').notNull().default(480),
  },
  (table) => [
    index('people_customer_idx').on(table.customerId),
    unique('people_customer_id_key').on(table.customerId, table.id),
    unique('people_customer_external_id_key').on(table.customerId, table.externalId),
    uniqueIndex('people_customer_login_name_key').on(
      table.customerId,
      sql`coalesce(${table.loginName}, 'person-' || ${table.id}::text)`,
    ),
    check('people_external_id_check', sql`length(trim(${table.externalId})) between 1 and 160`),
    check(
      'people_login_name_check',
      sql`${table.loginName} <> 'leser' and ${table.loginName} ~ '^[a-z0-9._-]{1,100}$'`,
    ),
    check('people_role_check', sql`${table.role} in ('project_manager','team_member')`),
    check('people_capacity_check', sql`${table.capacityMinutes} between 1 and 1440`),
  ],
);

export const planningState = pgTable(
  'planning_state',
  {
    customerId: uuid('customer_id')
      .primaryKey()
      .references(() => customers.id),
    revision: integer('revision').notNull().default(0),
    previous: jsonb('previous'),
  },
  (t) => [check('planning_state_revision_check', sql`${t.revision} >= 0`)],
);
export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    name: text('name').notNull(),
  },
  (t) => [
    unique('projects_customer_id_key').on(t.customerId, t.id),
    check('projects_name_check', sql`length(trim(${t.name})) between 1 and 180`),
  ],
);
export const projectMembers = pgTable(
  'project_members',
  {
    customerId: uuid('customer_id').notNull(),
    projectId: uuid('project_id').notNull(),
    personId: uuid('person_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.customerId, t.projectId, t.personId] }),
    foreignKey({
      name: 'project_members_project_fk',
      columns: [t.customerId, t.projectId],
      foreignColumns: [projects.customerId, projects.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'project_members_person_fk',
      columns: [t.customerId, t.personId],
      foreignColumns: [people.customerId, people.id],
    }),
  ],
);
export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    title: text('title').notNull(),
    note: text('note').notNull().default(''),
    projectId: uuid('project_id'),
    durationMinutes: integer('duration_minutes').notNull(),
    priority: text('priority', { enum: ['high', 'medium', 'low'] }).notNull(),
    dueAt: timestamp('due_at', { mode: 'string' }),
    status: text('status', {
      enum: ['open', 'proposed', 'scheduled', 'in_progress', 'done'],
    }).notNull(),
  },
  (t) => [
    unique('tasks_customer_id_key').on(t.customerId, t.id),
    unique('tasks_customer_project_id_key').on(t.customerId, t.projectId, t.id),
    foreignKey({
      name: 'tasks_project_fk',
      columns: [t.customerId, t.projectId],
      foreignColumns: [projects.customerId, projects.id],
    }),
    index('tasks_customer_idx').on(t.customerId),
    check('tasks_note_length', sql`length(${t.note}) <= 500`),
    check('tasks_title_check', sql`length(trim(${t.title})) between 1 and 180`),
    check(
      'tasks_duration_minutes_check',
      sql`${t.durationMinutes} between 1 and ${maxTaskMinutes}`.inlineParams(),
    ),
    check('tasks_priority_check', sql`${t.priority} in ('high','medium','low')`),
    check(
      'tasks_status_check',
      sql`${t.status} in ('open','proposed','scheduled','in_progress','done')`,
    ),
  ],
);
export const taskDependencies = pgTable(
  'task_dependencies',
  {
    customerId: uuid('customer_id').notNull(),
    projectId: uuid('project_id').notNull(),
    taskId: uuid('task_id').notNull(),
    predecessorId: uuid('predecessor_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.customerId, t.taskId, t.predecessorId] }),
    index('task_dependencies_predecessor_idx').on(t.customerId, t.predecessorId),
    check('task_dependencies_distinct_check', sql`${t.taskId} <> ${t.predecessorId}`),
    foreignKey({
      name: 'task_dependencies_task_fk',
      columns: [t.customerId, t.projectId, t.taskId],
      foreignColumns: [tasks.customerId, tasks.projectId, tasks.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'task_dependencies_predecessor_fk',
      columns: [t.customerId, t.projectId, t.predecessorId],
      foreignColumns: [tasks.customerId, tasks.projectId, tasks.id],
    }).onDelete('cascade'),
  ],
);
export const availabilityRules = pgTable(
  'availability_rules',
  {
    id: uuid('id').primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    personId: uuid('person_id').notNull(),
    weekday: integer('weekday').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
  },
  (t) => [
    unique('rules_person_weekday_key').on(t.customerId, t.personId, t.weekday),
    check('availability_rules_weekday_check', sql`${t.weekday} between 1 and 7`),
    check(
      'availability_rules_start_time_check',
      sql`${t.startTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`,
    ),
    check(
      'availability_rules_end_time_check',
      sql`${t.endTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`,
    ),
    check('availability_rules_check', sql`${t.startTime} < ${t.endTime}`),
    foreignKey({
      columns: [t.customerId, t.personId],
      foreignColumns: [people.customerId, people.id],
    }),
  ],
);
export const availabilityExceptions = pgTable(
  'availability_exceptions',
  {
    id: uuid('id').primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    personId: uuid('person_id').notNull(),
    date: date('date').notNull(),
    startTime: text('start_time'),
    endTime: text('end_time'),
  },
  (t) => [
    unique('exceptions_person_date_key').on(t.customerId, t.personId, t.date),
    check(
      'availability_exceptions_check',
      sql`(${t.startTime} is null and ${t.endTime} is null) or (${t.startTime} is not null and ${t.endTime} is not null and ${t.startTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and ${t.endTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and ${t.startTime} < ${t.endTime})`,
    ),
    foreignKey({
      columns: [t.customerId, t.personId],
      foreignColumns: [people.customerId, people.id],
    }),
  ],
);
export const assignments = pgTable(
  'task_assignments',
  {
    id: uuid('id').primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    taskId: uuid('task_id').notNull(),
    sharePercent: integer('share_percent'),
    personId: uuid('person_id').notNull(),
    startAt: timestamp('start_at', { mode: 'string' }).notNull(),
    endAt: timestamp('end_at', { mode: 'string' }).notNull(),
    state: text('state', { enum: ['proposed', 'confirmed'] }).notNull(),
    isLocked: boolean('is_locked').notNull(),
    isManual: boolean('is_manual').notNull().default(false),
    reason: text('reason').notNull(),
    alternativeSlots: jsonb('alternative_slots').$type<Slot[]>(),
    alternativePersonId: uuid('alternative_person_id'),
    alternativeStartAt: timestamp('alternative_start_at', { mode: 'string' }),
    alternativeEndAt: timestamp('alternative_end_at', { mode: 'string' }),
  },
  (t) => [
    unique('assignment_slot_key').on(t.customerId, t.taskId, t.personId, t.startAt, t.endAt),
    uniqueIndex('assignment_fixed_task_key')
      .on(t.customerId, t.taskId)
      .where(sql`${t.sharePercent} is null`),
    check(
      'task_assignments_share_check',
      sql`${t.sharePercent} is null or (${t.sharePercent} between 1 and 100 and (${t.state} = 'confirmed' or ${t.sharePercent} = 100) and ${t.alternativePersonId} is null)`,
    ),
    check(
      'task_assignments_alternative_slots_check',
      sql`${t.alternativeSlots} is null or (${t.state} = 'proposed' and jsonb_typeof(${t.alternativeSlots}) = 'array' and jsonb_array_length(${t.alternativeSlots}) > 0)`,
    ),
    check('task_assignments_check', sql`${t.startAt} < ${t.endAt}`),
    check('task_assignments_state_check', sql`${t.state} in ('proposed','confirmed')`),
    check(
      'task_assignments_check1',
      sql`(${t.alternativePersonId} is null and ${t.alternativeStartAt} is null and ${t.alternativeEndAt} is null) or (${t.alternativePersonId} is not null and ${t.alternativeStartAt} is not null and ${t.alternativeEndAt} is not null and ${t.alternativeStartAt} < ${t.alternativeEndAt})`,
    ),
    foreignKey({
      columns: [t.customerId, t.personId],
      foreignColumns: [people.customerId, people.id],
    }),
    foreignKey({ columns: [t.customerId, t.taskId], foreignColumns: [tasks.customerId, tasks.id] }),
    foreignKey({
      columns: [t.customerId, t.alternativePersonId],
      foreignColumns: [people.customerId, people.id],
    }),
  ],
);
export const unplannedTasks = pgTable(
  'unplanned_tasks',
  {
    id: uuid('id').primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    taskId: uuid('task_id').notNull(),
    reason: text('reason').notNull(),
  },
  (t) => [
    unique('unplanned_task_key').on(t.customerId, t.taskId),
    foreignKey({ columns: [t.customerId, t.taskId], foreignColumns: [tasks.customerId, tasks.id] }),
  ],
);
