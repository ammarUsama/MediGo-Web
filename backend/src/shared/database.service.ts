import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import type { QueryResultRow } from 'pg';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool = new Pool({ connectionString: process.env.DATABASE_URL });
  query<T extends QueryResultRow = any>(sql: string, values?: unknown[]) {
    return this.pool.query<T>(sql, values);
  }
  connect() { return this.pool.connect(); }
  async onModuleDestroy() { await this.pool.end(); }
}
