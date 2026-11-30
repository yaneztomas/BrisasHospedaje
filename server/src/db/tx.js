import { getPool } from './pool.js';

export async function withTransaction(fn, existingClient = null) {
  if (existingClient) {
    const savepoint = 'sp_nested_tx';
    await existingClient.query(`SAVEPOINT ${savepoint}`);
    try {
      const result = await fn(existingClient);
      await existingClient.query(`RELEASE SAVEPOINT ${savepoint}`);
      return result;
    } catch (err) {
      await existingClient.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      throw err;
    }
  }

  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
    }
    throw err;
  } finally {
    client.release();
  }
}
