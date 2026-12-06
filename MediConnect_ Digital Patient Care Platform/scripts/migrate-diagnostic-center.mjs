import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { DataSource } from 'typeorm';
import { DiagnosticCenter1796500000000 } from '../dist/database/migrations/1796500000000-diagnostic-center.js';
import { validateEnvironment } from '../dist/config/env.validation.js';

if (existsSync('.env')) process.loadEnvFile('.env');
const config = validateEnvironment(process.env);
const source = new DataSource({
  type: 'postgres',
  host: config.DB_HOST,
  port: Number(config.DB_PORT),
  username: config.DB_USERNAME,
  password: config.DB_PASSWORD,
  database: config.DB_DATABASE,
  ssl: config.DB_SSL === 'true',
  synchronize: false,
  migrations: [DiagnosticCenter1796500000000],
});
try {
  await source.initialize();
  const migrations = await source.runMigrations({ transaction: 'all' });
  console.log(
    `Diagnostic schema upgrade completed: ${migrations.length} migration(s)`,
  );
} catch {
  console.error(
    'Diagnostic schema upgrade failed. Check database access and the existing schema.',
  );
  process.exitCode = 1;
} finally {
  if (source.isInitialized) await source.destroy();
}
