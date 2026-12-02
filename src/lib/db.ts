import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { Pool, type QueryResultRow } from "pg";

const globalForPool = globalThis as unknown as { rodokmenPool?: Pool };

function createPool() {
  // pg dnes berie sslmode=require ako verify-full a varuje; povieme to explicitne.
  const connectionString = process.env.DATABASE_URL?.replace("sslmode=require", "sslmode=verify-full");
  const pool = new Pool({ connectionString, max: 5 });
  // Na Verceli (Fluid compute) zatvorí nečinné spojenia pred uspatím inštancie.
  attachDatabasePool(pool);
  return pool;
}

export const pool = (globalForPool.rodokmenPool ??= createPool());

export async function query<Row extends QueryResultRow>(text: string, values: unknown[] = []) {
  const result = await pool.query<Row>(text, values);
  return result.rows;
}

export type Tx = { query: <Row extends QueryResultRow>(text: string, values?: unknown[]) => Promise<Row[]> };

/** Viac príkazov naraz alebo nič (úprava + záznam do histórie zmien). */
export async function transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  const tx: Tx = {
    query: async <Row extends QueryResultRow>(text: string, values: unknown[] = []) =>
      (await client.query<Row>(text, values)).rows,
  };
  try {
    await client.query("begin");
    const result = await work(tx);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
