-- Учебный пользователь для проверяющего.
--
-- Права ограничены схемой public и таблицей "Task": чтение, добавление,
-- изменение и удаление. Владельцем таблиц этот пользователь не становится,
-- к другим ролям/базам доступа нет.
--
-- Запуск (владельцем БД, подставив свой пароль):
--   psql "$DATABASE_URL" -v reviewer_password='<пароль>' -f src/prisma/reviewer-access.sql
--
-- Пароль не хранится в репозитории: он передаётся преподавателю лично.

\set ON_ERROR_STOP on

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'task_reviewer') THEN
    CREATE ROLE task_reviewer LOGIN;
  END IF;
END
$$;

ALTER ROLE task_reviewer
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS
  PASSWORD :'reviewer_password';

-- Доступ к схеме и только к учебной таблице.
REVOKE ALL ON SCHEMA public FROM task_reviewer;
GRANT USAGE ON SCHEMA public TO task_reviewer;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."Task" TO task_reviewer;

-- Стоит вызвать повторно, если таблица пересоздавалась.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO task_reviewer;
