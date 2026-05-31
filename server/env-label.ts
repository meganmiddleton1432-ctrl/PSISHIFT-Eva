// Tiny helper to label which server an event happened on. Dev and the
// deployed (published) server share the same DATABASE_URL, so behavior rows
// land in one table; this stamp is how the behavior monitor tells them apart.
export type ServerEnv = 'deployed' | 'dev';

export function serverEnv(): ServerEnv {
  return process.env.NODE_ENV === 'production' ? 'deployed' : 'dev';
}
