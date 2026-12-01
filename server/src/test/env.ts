import { existsSync } from 'node:fs'

/** Окрема схема PostgreSQL для тестів: дані розробки в схемі public лишаються недоторканими. */
export const TEST_SCHEMA = 'courseflow_test'

/** Адреса тестової бази: та сама, що в .env, але з іншою схемою. */
export function testDatabaseUrl(schema: string = TEST_SCHEMA): string {
  if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env')
  const base = process.env.DATABASE_URL
  if (!base) throw new Error('DATABASE_URL не задано: скопіюйте .env.example у .env')
  const url = new URL(base)
  url.searchParams.set('schema', schema)
  return url.toString()
}
