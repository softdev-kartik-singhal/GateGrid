import { z } from 'zod';

const environment = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  APP_ORIGIN: z
    .url()
    .refine((value) => {
      const url = new URL(value);
      return url.origin === value && ['http:', 'https:'].includes(url.protocol);
    })
    .default('http://127.0.0.1:4100'),
});

export function readHttpEnv(input: NodeJS.ProcessEnv) {
  const result = environment.safeParse(input);
  if (!result.success) throw new Error('Invalid environment. Check NODE_ENV, PORT and APP_ORIGIN.');
  if (result.data.NODE_ENV === 'production' && !result.data.APP_ORIGIN.startsWith('https://'))
    throw new Error('Production requires an HTTPS origin.');
  return result.data;
}

// Keep the URI out of the Express config and never include driver input in validation errors.
export function readEnv(input: NodeJS.ProcessEnv = process.env) {
  const http = readHttpEnv(input);
  const uri = input.MONGODB_URI;
  const invalid = new Error('Set MONGODB_URI to a valid MongoDB Atlas SRV URI for gategrid.');
  if (!uri || !URL.canParse(uri)) throw invalid;
  const parsed = new URL(uri);
  if (
    parsed.protocol !== 'mongodb+srv:' ||
    !parsed.hostname.endsWith('.mongodb.net') ||
    !parsed.username ||
    !parsed.password ||
    parsed.port ||
    parsed.hash ||
    !['', '/', '/gategrid'].includes(parsed.pathname)
  )
    throw invalid;
  for (const [key, value] of parsed.searchParams) {
    const option = key.toLowerCase();
    if (
      (['tls', 'ssl'].includes(option) && value !== 'true') ||
      ['tlsinsecure', 'tlsallowinvalidcertificates', 'tlsallowinvalidhostnames'].includes(option)
    )
      throw invalid;
  }
  parsed.pathname = '/gategrid';
  return { ...http, MONGODB_URI: parsed.href };
}
export type Config = ReturnType<typeof readHttpEnv>;
