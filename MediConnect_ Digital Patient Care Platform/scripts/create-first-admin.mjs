import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import * as bcrypt from 'bcrypt';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataSource } from 'typeorm';
import { CreateAdminDto } from '../dist/admins/dtos/create-admin.dto.js';
import { Admins } from '../dist/admins/entities/admins.entity.js';
import { validateEnvironment } from '../dist/config/env.validation.js';

// Messages from this class are safe to print; other errors are kept generic.
class SetupError extends Error {}

async function ask(question, hidden = false) {
  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    },
  });
  const prompt = createInterface({ input: process.stdin, output, terminal: true });
  prompt.on('SIGINT', () => {
    process.stdout.write('\nCancelled\n');
    process.exit(1);
  });
  try {
    const answer = prompt.question(question);
    muted = hidden;
    return await answer;
  } finally {
    prompt.close();
    if (hidden) process.stdout.write('\n');
  }
}

async function readAdmin() {
  const env = process.env;
  if (env.FIRST_ADMIN_EMAIL || env.FIRST_ADMIN_PASSWORD) {
    return {
      full_name: env.FIRST_ADMIN_NAME,
      email: env.FIRST_ADMIN_EMAIL,
      phone: env.FIRST_ADMIN_PHONE,
      password: env.FIRST_ADMIN_PASSWORD,
    };
  }
  if (!process.stdin.isTTY) {
    throw new SetupError(
      'Run this in a terminal, or set FIRST_ADMIN_NAME, FIRST_ADMIN_EMAIL, FIRST_ADMIN_PHONE and FIRST_ADMIN_PASSWORD',
    );
  }
  const full_name = (await ask('Full name: ')).trim();
  const email = (await ask('Email: ')).trim();
  const phone = (await ask('Phone: ')).trim();
  const password = await ask('Password (hidden): ', true);
  if (password !== (await ask('Repeat password (hidden): ', true))) {
    throw new SetupError('Passwords do not match');
  }
  return { full_name, email, phone, password };
}

async function requireNoAdmin(manager) {
  if (await manager.count(Admins)) {
    throw new SetupError(
      'An Admin already exists. Nothing was changed; use POST /admins with an Admin token instead',
    );
  }
}

let source;
try {
  if (existsSync('.env')) process.loadEnvFile('.env');
  let config;
  try {
    config = validateEnvironment(process.env);
  } catch (error) {
    throw new SetupError(error.message);
  }
  source = new DataSource({
    type: 'postgres',
    host: config.DB_HOST,
    port: config.DB_PORT,
    username: config.DB_USERNAME,
    password: config.DB_PASSWORD,
    database: config.DB_DATABASE,
    ssl: config.DB_SSL === 'true',
    synchronize: false,
    entities: [Admins],
  });
  await source.initialize();
  await requireNoAdmin(source.manager);

  const dto = plainToInstance(CreateAdminDto, await readAdmin());
  const errors = await validate(dto);
  if (errors.length) {
    throw new SetupError(
      errors.flatMap((error) => Object.values(error.constraints ?? {})).join('\n'),
    );
  }
  const password = await bcrypt.hash(dto.password, 10);

  await source.transaction(async (manager) => {
    // Two runs at the same time must not both create a first Admin.
    await manager.query('LOCK TABLE "ADMIN" IN EXCLUSIVE MODE');
    await requireNoAdmin(manager);
    await manager.save(
      manager.create(Admins, {
        full_name: dto.full_name,
        email: dto.email.toLowerCase(),
        phone: dto.phone,
        password,
      }),
    );
  });
  console.log('First Admin created. Log in with POST /auth/admin/login');
} catch (error) {
  console.error(
    error instanceof SetupError
      ? error.message
      : 'Could not create the Admin. Check database access and that the tables exist',
  );
  process.exitCode = 1;
} finally {
  if (source?.isInitialized) await source.destroy();
}
