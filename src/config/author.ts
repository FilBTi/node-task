export type Author = {
  login: string;
  fullName: string;
};

export function readAuthor(
  environment: NodeJS.ProcessEnv = process.env,
): Author {
  const login = environment['MOODLE_LOGIN']?.trim();
  if (!login) {
    throw new Error('MOODLE_LOGIN не задан (логин Moodle для поля ownerLogin)');
  }

  const fullName = environment['MOODLE_FULL_NAME']?.trim();
  if (!fullName) {
    throw new Error('MOODLE_FULL_NAME не задан (ФИО для GET /api/author/)');
  }

  return { login, fullName };
}
