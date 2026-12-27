import { z } from 'zod';

/** The one strict form of an address and of a domain that every check in pitches agrees on. */

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(255)
  .regex(/^[a-z0-9][a-z0-9._%+-]{0,63}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/);

export const domainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(255)
  .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/);

export const personNameSchema = z
  .string()
  .trim()
  .min(2, 'Enter the person’s name.')
  .max(120, 'That name is too long.')
  .regex(/^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u, 'Enter a name using letters only.');
