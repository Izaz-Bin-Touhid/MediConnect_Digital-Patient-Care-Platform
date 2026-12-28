// CORS_ORIGINS is a comma-separated list such as http://localhost:5173
export function parseCorsOrigins(value: unknown): string[] {
  if (typeof value !== 'string') {
    return [];
  }
  return value.split(',').map((origin) => origin.trim()).filter(Boolean);
}

export function isValidOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol) && url.origin === origin;
  } catch {
    return false;
  }
}
