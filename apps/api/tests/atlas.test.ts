import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { readEnv } from '../src/config/env.js';

describe('Atlas-only runtime configuration', () => {
  const authority = randomUUID() + ':' + randomUUID() + '@example.mongodb.net';
  const base = 'mongodb+srv://' + authority;
  it('selects gategrid on bare Atlas addresses and preserves options', () => {
    for (const suffix of ['', '/', '/gategrid']) {
      const uri = readEnv({ MONGODB_URI: base + suffix + '?retryWrites=true' }).MONGODB_URI;
      expect(new URL(uri).pathname).toBe('/gategrid');
      expect(new URL(uri).search).toBe('?retryWrites=true');
    }
  });
  it('fails closed on missing, local, non-Atlas, wrong database or insecure configuration', () => {
    for (const uri of [
      '',
      'mongodb://localhost/gategrid',
      'mongodb+srv://localhost/',
      base + '.example/',
      base + '/admin',
      base + '/?tls=false',
      base + '/?ssl=false',
      base + '/?tlsAllowInvalidCertificates=true',
    ]) {
      expect(() => readEnv({ MONGODB_URI: uri })).toThrow(
        /^Set MONGODB_URI to a valid MongoDB Atlas SRV URI for gategrid\.$/,
      );
    }
    expect(() => readEnv({})).toThrow();
  });
});
