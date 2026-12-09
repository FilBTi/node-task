import { type Author, readAuthor } from '../config/author.ts';

export function getAuthor(): Author {
  return readAuthor();
}

export { type Author, readAuthor } from '../config/author.ts';
