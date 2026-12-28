import { Pool, type PoolClient } from "pg";

const globalForDb = globalThis as unknown as { __asterPool?: Pool };

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env.local and run `npm run db:setup`.",
    );
  }
  return new Pool({ connectionString, max: 5 });
}

export function getPool(): Pool {
  if (!globalForDb.__asterPool) globalForDb.__asterPool = createPool();
  return globalForDb.__asterPool;
}

export type DbRole = "anon" | "authenticated";

/**
 * Runs `fn` in a transaction scoped to the given role and JWT claims, exactly
 * like Supabase PostgREST does per request. RLS policies are enforced against
 * `auth.uid()` / the role, so queries here can never exceed the caller's rights.
 */
export async function withRole<T>(
  role: DbRole,
  userId: string | null,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  if (role === "authenticated" && !userId) {
    throw new Error("withRole(authenticated) requires a userId");
  }

  const client = await getPool().connect();
  try {
    await client.query("begin");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(userId ? { sub: userId, role } : { role }),
    ]);
    await client.query(`set local role ${role}`);
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Direct connection with the table owner's rights (the local equivalent of the
 * Supabase service role). Only for the auth adapter and server-only reads that
 * happen before a tenant context exists.
 */
export async function withService<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}
