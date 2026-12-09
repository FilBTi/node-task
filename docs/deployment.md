# Размещение БД, проверяемый доступ и деплой

Документ описывает сравнение площадок, выбранный вариант, ограниченный доступ
проверяющего и воспроизводимый запуск.

## 1. Сравнение площадок (дата проверки — 09.12.2026)

| Вариант | СУБД | Модель оплаты | Ограничения | Результат проверки | Источник |
| --- | --- | --- | --- | --- | --- |
| **Supabase (выбрано)** | PostgreSQL 17 | **постоянный бесплатный тариф** | 500 МБ; пауза после недели простоя; session pooler 5432 (IPv4) + TLS; transaction pooler 6543 — не использовать | подключение проверено: TLSv1.3, `select version()` → PostgreSQL 17.12 | supabase.com/pricing |
| Timeweb Cloud (отеч.) | PostgreSQL 14–18 | только платно от 200 ₽/мес; грант 1–6 мес — **временный**, для ИП/юрлиц | зависит от тарифа | сайт `HTTP/2 200`, :443 открыт | timeweb.cloud |
| MongoDB Atlas | MongoDB 8.0 | постоянный бесплатный M0 | 512 МБ, лимиты IOPS | не выбран: другая модель данных, нужна переделка приложения | mongodb.com/pricing |
| Helios (факультетский) | не определена | — | — | **доступа нет**: имя хоста не резолвится (`ENOTFOUND`, NXDOMAIN) | материалы факультета |

Постоянный бесплатный тариф (Free Plan / M0) отличается от временного гранта.

## 2. Почему Supabase

- Постоянный бесплатный тариф без срока и без оплаты студентом.
- PostgreSQL совместим с текущим Prisma-слоем без переписывания кода.
- Session pooler на порту **5432**: IPv4 и обязательный TLS; прямое подключение
  `db.<ref>.supabase.co` на новых проектах IPv6-only и недоступно с машины без IPv6.
- Transaction pooler (**6543**) не используется: рвёт сессионные настройки ролей.

## 3. Проверяемый доступ к учебной таблице

Учебная таблица — `public."Task"` (см. `src/prisma/contract.prisma`).
Проверяющему выдаётся роль `task_reviewer` (`src/prisma/reviewer-access.sql`):

- только DML на `public."Task"`: `SELECT`, `INSERT`, `UPDATE`, `DELETE`;
- без `SUPERUSER`, `CREATEDB`, `CREATEROLE`, `INHERIT`, `BYPASSRLS`;
- `REVOKE ALL ON SCHEMA public` + `GRANT USAGE ON SCHEMA public`.

**Ограничение Supabase.** Роль `task_reviewer` подключается через pooler, но
`SELECT` даёт `permission denied for table Task`: у роли нет `USAGE` на схему
`public`. `reviewer-access.sql` нужно выполнить **владельцем схемы** (SQL Editor
Supabase), после чего роль получает `USAGE` и права DML. Только так выполняется
зачётное условие «подтверждены запись в БД и чтение из неё».

## 4. Схема данных

| Поле API | Столбец БД | Тип | По умолчанию |
| --- | --- | --- | --- |
| `id` | `"id"` | `uuid` PK | `gen_random_uuid()` |
| `ownerLogin` | `"ownerLogin"` | `text` | из `MOODLE_LOGIN` |
| `title` | `"title"` | `text` | — |
| `done` | `"done"` | `boolean` | `false` |
| `runId` | `"runId"` | `text` | — |
| `createdAt` | `"createdAt"` | `timestamptz` | `now()` |

Индекс: `(ownerLogin, runId)`.

## 5. Переменные окружения

| Переменная | Назначение |
| --- | --- |
| `DATABASE_URL` | PostgreSQL, session pooler 5432, `sslmode=require` |
| `API_TOKENS` | токены `Authorization: Bearer …` через запятую |
| `MOODLE_LOGIN` | логин Moodle — значение `ownerLogin` |
| `MOODLE_FULL_NAME` | ФИО для `GET /api/author/` |

Секреты — только в `.env`/`.env.local` (в `.gitignore`), в репозиторий не попадают.

## 6. Воспроизводимый запуск

```bash
npm ci --include=dev
npm run contract:emit
npx prisma db init          # создать public."Task" (один раз)
npm run seed:manual         # дело «Итоговая работа 24.10.2026: <логин>», runId=manual
npm run deploy:check        # конфигурация + БД + таблица
npm start                   # prestart проверит окружение; сервер поднимется даже при недоступной БД
```

Проверка:

```bash
curl -s https://practitask.ru/health
curl -s https://practitask.ru/login/
curl -s -H "Authorization: Bearer <токен>" https://practitask.ru/api/author/
```

## 7. Деплой на VPS

```bash
nvm install 24 && nvm use 24          # engines: >=20
git clone https://github.com/FilBTi/node-task.git && cd node-task
npm ci --include=dev && npm run contract:emit
```

Секреты — в `/etc/node-task/env` (права 600), systemd-юнит `EnvironmentFile=/etc/node-task/env`,
`ExecStart=/usr/bin/npm start`, `Restart=always`. Nginx — reverse-proxy на
`127.0.0.1:3000`, HTTPS через `certbot` (`bash scripts/setup-domain.sh`).
Порты 80/443 открыты, 5432 наружу не открывается (база в Supabase).

## 8. Передача доступов

- API: токен из `API_TOKENS` — личным сообщением в Moodle; в форум не публикуется.
- БД: `task_reviewer` + пароль — личным сообщением; session pooler, 5432, `sslmode=require`.
- В теме сообщения отметить: «отправлены доступы к API и БД».
