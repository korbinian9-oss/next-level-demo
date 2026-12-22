import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Pool } from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { seed } from '../database/seed.ts';
import { demoPersonId, demoRowId, north } from '../database/scenarios.ts';
import { postgresPlanningStore } from '../backend/adapters/planning.ts';
import { planningService } from '../backend/application/planning.ts';
import { taskAlternative, type Command } from '../shared/planning.ts';
import { monday } from './fixtures.ts';

test(
  'PostgreSQL: migrate a copy of existing plans and exercise the complete proposal lifecycle',
  { skip: !process.env.PROPOSAL_TEST_PG_SOCKET },
  async () => {
    const url = new URL(process.env.DATABASE_URL!);
    assert(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname));
    const suffix = Date.now().toString(),
      source = 'proposal_source_' + suffix,
      target = 'proposal_copy_' + suffix;
    const admin = new Pool({
      host: process.env.PROPOSAL_TEST_PG_SOCKET,
      port: Number(url.port || 5432),
      user: process.env.USER,
      database: 'postgres',
    });
    const owner = decodeURIComponent(url.username).replaceAll('"', '""');
    const directory = await mkdtemp(join(tmpdir(), 'proposal-migration-'));
    let db: (NodePgDatabase & { $client: Pool }) | undefined;
    try {
      await admin.query(`create database "${source}" owner "${owner}"`);
      url.pathname = '/' + source;
      db = drizzle(new Pool({ connectionString: url.href }));
      const journal = JSON.parse(await readFile('database/migrations/meta/_journal.json', 'utf8'));
      journal.entries = journal.entries.filter((entry: { idx: number }) => entry.idx < 10);
      await mkdir(join(directory, 'meta'));
      await writeFile(join(directory, 'meta/_journal.json'), JSON.stringify(journal));
      for (const entry of journal.entries)
        await writeFile(
          join(directory, entry.tag + '.sql'),
          await readFile('database/migrations/' + entry.tag + '.sql'),
        );
      await migrate(db, { migrationsFolder: directory });
      await seed(db, new Date('2027-01-11T06:00:00Z'));
      await db.$client.query(`update tasks set status='scheduled' where id=$1`, [
        demoRowId('31000000', 102),
      ]);
      await db.$client.query(
        `insert into task_assignments(id,customer_id,task_id,person_id,start_at,end_at,state,is_locked,is_manual,reason) values(gen_random_uuid(),$1,$2,$3,'2027-01-11T09:00','2027-01-11T13:00','confirmed',true,true,'Vorhandener fester Termin')`,
        [north, demoRowId('31000000', 102), demoPersonId(2)],
      );
      const existing = (
        await db.$client.query(
          `insert into tasks(id,customer_id,title,duration_minutes,priority,due_at,status) values(gen_random_uuid(),$1,'Vorhandene Verteilung',180,'medium',null,'scheduled') returning id`,
          [north],
        )
      ).rows[0].id;
      for (const day of ['2027-01-11', '2027-01-12'])
        await db.$client.query(
          `insert into task_assignments(id,customer_id,task_id,person_id,start_at,end_at,state,is_locked,is_manual,reason,share_percent) values(gen_random_uuid(),$1,$2,$3,$4,$5,'confirmed',false,true,'Vorhandener Teiltermin',100)`,
          [north, existing, demoPersonId(3), day + 'T14:00', day + 'T15:30'],
        );
      const oldDraft = (
        await db.$client.query(
          `insert into tasks(id,customer_id,title,duration_minutes,priority,due_at,status) values(gen_random_uuid(),$1,'Vorhandener Vorschlag',60,'low',null,'proposed') returning id`,
          [north],
        )
      ).rows[0].id;
      await db.$client.query(
        `insert into task_assignments(id,customer_id,task_id,person_id,start_at,end_at,state,is_locked,is_manual,reason,alternative_person_id,alternative_start_at,alternative_end_at) values(gen_random_uuid(),$1,$2,$3,'2027-01-13T16:00','2027-01-13T17:00','proposed',false,false,'Vorhandener Vorschlag',$3,'2027-01-14T16:00','2027-01-14T17:00')`,
        [north, oldDraft, demoPersonId(4)],
      );
      const before = await db.$client.query(
        'select to_jsonb(a) value from task_assignments a order by id',
      );
      const tasksBefore = await db.$client.query(
        'select to_jsonb(t) value from tasks t order by id',
      );
      await db.$client.end();
      db = undefined;
      await admin.query(`create database "${target}" template "${source}" owner "${owner}"`);
      url.pathname = '/' + target;
      db = drizzle(new Pool({ connectionString: url.href }));
      await migrate(db, { migrationsFolder: 'database/migrations' });
      assert.deepEqual(
        (
          await db.$client.query(
            "select to_jsonb(a)-'alternative_slots' value from task_assignments a order by id",
          )
        ).rows,
        before.rows,
      );
      assert.deepEqual(
        (await db.$client.query('select to_jsonb(t) value from tasks t order by id')).rows,
        tasksBefore.rows,
      );
      await migrate(db, { migrationsFolder: 'database/migrations' });
      const store = postgresPlanningStore(db),
        app = planningService(store, () => new Date('2027-01-11T06:00:00Z'));
      let plan = await app.read(north);
      const original = structuredClone(plan.assignments.filter((a) => a.state === 'confirmed'));
      const mutate = async (command: Command) => {
        plan = await app.mutate(north, {
          role: 'project_manager',
          actorId: demoPersonId(1),
          revision: plan.revision,
          command,
        });
        return plan;
      };
      await mutate({ type: 'generate', startDate: monday });
      assert(plan.assignments.some((a) => a.state === 'proposed' && a.sharePercent === 100));
      assert.deepEqual(
        plan.assignments.filter((a) => a.state === 'confirmed'),
        original,
      );
      const alternative = plan.assignments.find(
        (a) => a.state === 'proposed' && taskAlternative(plan, a.taskId).length,
      )!;
      assert(alternative);
      await mutate({ type: 'alternative', taskId: alternative.taskId });
      await mutate({
        type: 'schedule',
        taskId: oldDraft,
        durationMinutes: 60,
        isLocked: false,
        placements: [
          {
            personId: demoPersonId(2),
            startAt: monday + 'T13:00',
            endAt: monday + 'T13:30',
            sharePercent: 50,
          },
          {
            personId: demoPersonId(3),
            startAt: monday + 'T16:00',
            endAt: monday + 'T16:30',
            sharePercent: 50,
          },
        ],
      });
      assert.equal(
        plan.assignments.filter(
          (a) => a.taskId === oldDraft && a.state === 'proposed' && a.sharePercent === 50,
        ).length,
        2,
      );
      const part = plan.assignments.find((a) => a.state === 'proposed' && a.sharePercent === 100)!;
      assert(part);
      await mutate({
        type: 'move',
        taskId: part.taskId,
        from: part,
        personId: part.personId,
        startAt: part.startAt,
        isLocked: true,
      });
      await mutate({
        type: 'move',
        taskId: part.taskId,
        from: part,
        personId: part.personId,
        startAt: part.startAt,
        isLocked: false,
      });
      const draftTask = plan.tasks.find((t) => t.id === part.taskId)!;
      await mutate({
        ...draftTask,
        type: 'saveTask',
        durationMinutes: draftTask.durationMinutes + 1,
      });
      assert(!plan.assignments.some((a) => a.taskId === part.taskId));
      await mutate({ type: 'discard' });
      assert.deepEqual(plan.assignments, original);
      await mutate({ type: 'generate', startDate: monday });
      await mutate({ type: 'accept' });
      assert(plan.assignments.every((a) => a.state === 'confirmed' && !a.alternativeSlots));
      const accepted = structuredClone(plan.assignments),
        movable = plan.assignments.find((a) => a.sharePercent === 100 && a.taskId !== existing)!;
      await mutate({ type: 'backlog', taskId: movable.taskId });
      await mutate({ type: 'restore' });
      assert.deepEqual(plan.assignments, accepted);
      await mutate({ type: 'generate', startDate: monday });
      assert.deepEqual(plan.assignments, accepted);
      console.log(
        'PASS: existing plans copied and preserved by migration; real persistence of split drafts and alternatives, move/edit/discard/accept/backlog/restore.',
      );
      if (process.env.PROPOSAL_KEEP_TEST_DB === '1')
        console.log('Retained browser database: ' + target);
    } finally {
      await db?.$client.end();
      await admin.query(`drop database if exists "${source}"`);
      if (process.env.PROPOSAL_KEEP_TEST_DB !== '1')
        await admin.query(`drop database if exists "${target}"`);
      await admin.end();
      await rm(directory, { recursive: true, force: true });
    }
  },
);
