import { pool } from '../config/db';
import { Operator } from '@turnocloud/shared';

export class OperatorsService {
  async getAll(): Promise<Operator[]> {
    const result = await pool.query(
      'SELECT * FROM operators WHERE active = true ORDER BY id ASC'
    );
    return result.rows;
  }

  async getById(id: number): Promise<Operator | null> {
    const result = await pool.query(
      'SELECT * FROM operators WHERE id = $1 AND active = true LIMIT 1',
      [id]
    );
    return result.rows[0] ?? null;
  }
}