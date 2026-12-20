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
  MONGODB_URI: z
    .string()
    .regex(/^mongodb(\+srv)?:\/\//)
    .default('mongodb://127.0.0.1:27018/gategrid?replicaSet=rs0&directConnection=true'),
});

export function readEnv(input: NodeJS.ProcessEnv = process.env) {
  const result = environment.safeParse(input);
  if (!result.success)
    throw new Error('Invalid environment. Check PORT, NODE_ENV, APP_ORIGIN and MONGODB_URI.');
  const env = result.data;
  if (
    env.NODE_ENV === 'production' &&
    (!env.APP_ORIGIN.startsWith('https://') || !input.MONGODB_URI)
  ) {
    throw new Error('Production requires explicit MongoDB configuration and an HTTPS origin.');
  }
  return env;
}
export type Config = ReturnType<typeof readEnv>;
