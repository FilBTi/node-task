import { database } from '../prisma/database.ts';

export type TaskRow = {
  id: string;
  ownerLogin: string;
  title: string;
  done: boolean;
  runId: string;
  createdAt: Date;
};

export type TaskDto = {
  id: string;
  ownerLogin: string;
  title: string;
  done: boolean;
  runId: string;
  createdAt: string;
};

export function toDto(row: TaskRow): TaskDto {
  return {
    id: row.id,
    ownerLogin: row.ownerLogin,
    title: row.title,
    done: row.done,
    runId: row.runId,
    createdAt: row.createdAt.toISOString(),
  };
}

const tasks = () => database.orm.public.Task;

export function createTask(input: {
  title: string;
  runId: string;
  ownerLogin: string;
}): Promise<TaskRow> {
  return tasks()
    .select('id', 'ownerLogin', 'title', 'done', 'runId', 'createdAt')
    .create({
      title: input.title,
      runId: input.runId,
      ownerLogin: input.ownerLogin,
      done: false,
    });
}

export async function listTasks(
  ownerLogin: string,
  runId?: string,
): Promise<TaskRow[]> {
  const base = tasks().where(task => task.ownerLogin.eq(ownerLogin));
  const scoped =
    runId === undefined ? base : base.where(task => task.runId.eq(runId));
  return scoped
    .orderBy(task => task.createdAt.asc())
    .orderBy(task => task.id.asc())
    .all();
}

export function getTask(id: string): Promise<TaskRow | null> {
  return tasks().first({ id });
}

export function updateTask(
  id: string,
  patch: { title?: string; done?: boolean },
): Promise<TaskRow | null> {
  return tasks()
    .where({ id })
    .update({
      ...(patch.title !== undefined && { title: patch.title }),
      ...(patch.done !== undefined && { done: patch.done }),
    });
}

export function deleteTask(id: string): Promise<TaskRow | null> {
  return tasks().where({ id }).delete();
}

export async function ensureManualTask(
  ownerLogin: string,
  title: string,
  runId = 'manual',
): Promise<{ task: TaskRow; created: boolean }> {
  const existing = await getTaskByRunAndTitle(ownerLogin, runId, title);
  if (existing !== null) {
    return { task: existing, created: false };
  }
  const task = await createTask({ title, runId, ownerLogin });
  return { task, created: true };
}

export async function getTaskByRunAndTitle(
  ownerLogin: string,
  runId: string,
  title: string,
): Promise<TaskRow | null> {
  return tasks()
    .where(task => task.ownerLogin.eq(ownerLogin))
    .where(task => task.runId.eq(runId))
    .where(task => task.title.eq(title))
    .first();
}
