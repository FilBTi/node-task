import { buildApp } from './app.ts';
import { readAuthor } from './config/author.ts';
import { database } from './prisma/database.ts';

const port = Number(process.env['PORT']) || 3000;

const author = readAuthor();
console.log(`Author (Moodle): ${author.fullName} <${author.login}>`);

const app = buildApp();
const server = app.listen(port, () => {
  console.log(`Server is running at http://localhost:${port}`);
});

try {
  await database.orm.public.Task.all();
  console.log('Database connection established');
} catch (error) {
  console.error(
    'Database not ready at startup:',
    (error as Error)?.message ?? error,
  );
}

function shutdown(signal: string): void {
  console.log(`${signal} received: closing HTTP server`);
  server.close(() => {
    void database.close();
    console.log('HTTP server closed');
    process.exit(0);
  });
  // Не ждём вечно, если остались висящие соединения.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
