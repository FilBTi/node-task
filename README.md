# node-task — API дел (tasks)

## Размещение БД и деплой

Прод: <https://practitask.ru/> (HTTPS, nginx + systemd, база — Supabase).
Анализ площадок (Helios, Timeweb Cloud, Supabase, MongoDB Atlas), организация
проверяемого доступа к таблице `public."Task"` и шаги деплоя — в
[`docs/deployment.md`](docs/deployment.md).

## Конфигурация

Всё, что задаёт сервер, приходит из окружения (в исходниках секретов нет):

| Переменная | Что задаёт |
| --- | --- |
| `DATABASE_URL` | строка подключения к PostgreSQL (≥ 15) |
| `API_TOKENS` | допустимые токены `Authorization: Bearer <токен>` через запятую |
| `MOODLE_LOGIN` | логин Moodle автора — значение поля `ownerLogin` |
| `MOODLE_FULL_NAME` | ФИО автора — для `GET /api/author/` |

Логин и ФИО **не принимаются** из тела запросов: попытка передать `ownerLogin`
или `fullName` в теле даёт `400 неизвестное поле`.

```env
DATABASE_URL="postgresql://user:password@localhost:5432/mydb"
API_TOKENS="dev-token-1"
MOODLE_LOGIN="ivanov_ii"
MOODLE_FULL_NAME="Иванов Иван Иванович"
```

## Открытый логин и авторизация

- `GET /login/` (а также `GET /login` и `GET /`) — `200`, `Content-Type: text/plain`,
  тело — логин Moodle. **Доступен без токена** (это точка входа интерфейса).
- Все маршруты `/api/...` требуют `Authorization: Bearer <токен>` из `API_TOKENS`;
  иначе `401`. После входа интерфейс запрашивает `GET /api/author/` и показывает сведения.

## Модель и сопоставление с БД

Логическая модель → физическая таблица `Task` (схема `public`):

| Поле API | Тип в API | Столбец БД | Тип столбца |
| --- | --- | --- | --- |
| `id` | UUID-строка | `"id"` | `uuid` (PRIMARY KEY, DEFAULT `gen_random_uuid()`) |
| `ownerLogin` | строка | `"ownerLogin"` | `text` |
| `title` | строка | `"title"` | `text` |
| `done` | boolean | `"done"` | `boolean`, DEFAULT `false` |
| `runId` | строка | `"runId"` | `text` |
| `createdAt` | ISO 8601 UTC | `"createdAt"` | `timestamptz`, DEFAULT `now()` |

- Индексы: `@@index([ownerLogin, runId])` для выборки дел автора по прогону.
- Отдельной «внутренней» колонки нет: `id` типа `uuid` и есть ключ.
- `createdAt` хранится как `timestamptz` и отдаётся через `toISOString()` — всегда UTC с `Z`
  (например, `2026-10-24T09:15:00.000Z`).
- `id`, `ownerLogin`, `createdAt` и начальное `done=false` задаёт сервер:
  `id` — `@default(sql`gen_random_uuid()`)` (генерирует PostgreSQL), `createdAt` —
  `@default(now())`, `ownerLogin` — из `MOODLE_LOGIN`, `done` — явно `false` в сервисе.

Контракт Prisma 8 — `src/prisma/contract.prisma`; типы пересобираются
`npm run contract:emit`.

## HTTP-интерфейс

Все маршруты `/api/` оканчиваются на `/`. Тело ответов — JSON; ошибки —
`{"error":"краткое описание"}`.

| Метод | Маршрут | Токен | Тело | Успех |
| --- | --- | --- | --- | --- |
| GET | `/login/` | нет | — | `200`, `text/plain`, логин |
| GET | `/health` | нет | — | `200` `{"status":"ok","db":"up"}` или `503` |
| GET | `/api/author/` | да | — | `200` `{"login","fullName"}` |
| POST | `/api/tasks/` | да | `title`, `runId` | `201` + дело |
| GET | `/api/tasks/?runId=…` | да | — | `200` + массив (`[]` если пусто) |
| GET | `/api/tasks/:id/` | да | — | `200` + дело |
| PATCH | `/api/tasks/:id/` | да | `title` и/или `done` | `200` + обновлённое дело |
| DELETE | `/api/tasks/:id/` | да | — | `204` без тела |

Дело в ответе:

```json
{
  "id": "2f1c9a06-5c1e-4c7e-9d0a-6a1b2c3d4e5f",
  "ownerLogin": "ivanov_ii",
  "title": "Купить хлеб",
  "done": false,
  "runId": "run-42",
  "createdAt": "2026-10-24T09:15:00.000Z"
}
```

`GET /api/tasks/` возвращает только дела текущего автора (`ownerLogin` из
конфигурации); `?runId=` дополнительно фильтрует по прогону.

## Коды ошибок

- `400` — битый/не-объектный JSON; лишние поля; неверные типы и длины;
  `:id` не UUID.
- `401` — нет токена, нет схемы `Bearer`, неизвестный токен.
- `404` — дело не найдено.
- `503` — ошибка БД (недоступна, неверные учётные данные и т.п.).

Правила валидации: `title` — строка, после `trim` 1–200 символов; `runId` —
1–64 символа `A-Z a-z 0-9 _ -`; `done` — только `boolean`; в `POST` ровно
поля `title`,`runId`, в `PATCH` непустой набор из `title`/`done`.

## Ручное дело «Итоговая работа»

Дело «Итоговая работа 24.10.2026: `<логин Moodle>`» с `runId="manual"`
создаётся через приложение (ORM Prisma 8), а не SQL-вставкой:

```bash
npm run seed:manual
```

Скрипт идемпотентен: повторный запуск не создаёт дубликат (ищет по
`ownerLogin`, `runId`, `title`). Пример вывода:

```
Создано дело:
{ id: '…', ownerLogin: 'ivanov_ii', title: 'Итоговая работа 24.10.2026: ivanov_ii',
  done: false, runId: 'manual', createdAt: '2026-10-24T…Z' }
```

## Запуск и проверка

```bash
npm ci
npm run contract:emit      # пересобрать типы по контракту
npx prisma db init         # создать таблицу "Task" (один раз, нужен DATABASE_URL)
npm run deploy:check       # конфигурация + БД + таблица Task
npm start                  # prestart проверит конфигурацию, затем запустит сервер
```

`prestart` не подключается к БД: если база лежит, сервер всё равно поднимется,
а `GET /health` вернёт `503` с `{"status":"error","db":"down"}`.
```bash
curl -i http://localhost:3000/login/
curl -i -H 'Authorization: Bearer dev-token-1' http://localhost:3000/api/author/
curl -i -H 'Authorization: Bearer dev-token-1' -H 'Content-Type: application/json' \
     -d '{"title":"Купить хлеб","runId":"run-42"}' http://localhost:3000/api/tasks/
```

## Версии окружения

| Компонент | Версия |
| --- | --- |
| Node.js | >= 20 (проверено на 24.19.0) |
| PostgreSQL | 17.12 (Supabase, managed) |
| Prisma 8 (`@prisma/orm-postgres`) | 8.0.0-rc.28 |
| Express | 5.x |
| `tsx` | 4.23 |

## Развёртывание

Прод: <https://practitask.ru/> — VPS, nginx как reverse-proxy, HTTPS через
`certbot`, запуск под systemd; наружу открыты только 80/443. База — Supabase,
**session pooler, порт 5432, `sslmode=require`**; прямое подключение
`db.<ref>.supabase.co` (IPv6-only) и transaction pooler (6543) не используются.

Секреты хранятся только на сервере (`/etc/node-task/env`, права 600) и в
локальном `.env` (в `.gitignore`); в репозитории только `.env.example`.

| Переменная | Назначение |
| --- | --- |
| `DATABASE_URL` | PostgreSQL, session pooler 5432, `?sslmode=require` |
| `API_TOKENS` | допустимые токены через запятую |
| `MOODLE_LOGIN` | логин Moodle -> `ownerLogin` |
| `MOODLE_FULL_NAME` | ФИО -> `GET /api/author/` |

Деплой на чистую машину:

```bash
git clone https://github.com/FilBTi/node-task.git && cd node-task
npm ci --include=dev
npm run contract:emit
npx prisma db init
npm run seed:manual
npm run deploy:check
npm start
```

Проверяющему выдаётся отдельная роль `task_reviewer` с правами только DML на
`public."Task"` (`src/prisma/reviewer-access.sql`); подключение — session pooler,
порт 5432, `sslmode=require`. Токены и пароли передаются лично, в репозиторий и
форум не публикуются. Подробнее — [`docs/deployment.md`](docs/deployment.md).
