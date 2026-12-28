import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ENTRIES = 10000;

// Kept in memory: counts reset on restart and are not shared between servers.
@Injectable()
export class LoginAttemptsService {
  private readonly attempts = new Map<string, { count: number; resetAt: number }>();

  async run<T>(
    role: string,
    account: string,
    ip: string,
    login: () => Promise<T>,
  ): Promise<T> {
    const key = JSON.stringify([role, account, ip]);
    this.register(key);
    const result = await login();
    this.attempts.delete(key);
    return result;
  }

  // Counted before the password check so parallel requests cannot pass the limit.
  private register(key: string) {
    const now = Date.now();
    const current = this.attempts.get(key);

    if (current && current.resetAt > now) {
      if (current.count >= MAX_ATTEMPTS) {
        const minutes = Math.ceil((current.resetAt - now) / 60000);
        throw new HttpException(
          {
            message: `Too many failed login attempts. Try again in ${minutes} minute(s)`,
            error: 'Too Many Requests',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      current.count += 1;
      return;
    }

    this.attempts.delete(key);
    if (this.attempts.size >= MAX_ENTRIES) {
      this.makeRoom(now);
    }
    this.attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
  }

  private makeRoom(now: number) {
    for (const [key, entry] of this.attempts) {
      if (entry.resetAt <= now) this.attempts.delete(key);
    }
    // Entries are stored oldest first.
    for (const key of this.attempts.keys()) {
      if (this.attempts.size < MAX_ENTRIES) break;
      this.attempts.delete(key);
    }
  }
}
