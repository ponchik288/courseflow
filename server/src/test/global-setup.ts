import { execSync } from 'node:child_process'
import { PrismaClient } from '@prisma/client'
import { TEST_SCHEMA, testDatabaseUrl } from './env'

/**
 * Виконується один раз перед тестами API: створює чисту тестову схему
 * й застосовує до неї всі міграції, тож тести перевіряють і самі міграції.
 */
export default async function setup() {
  const url = testDatabaseUrl()
  const prisma = new PrismaClient({ datasources: { db: { url } } })
  try {
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${TEST_SCHEMA}" CASCADE`)
  } catch (error) {
    throw new Error('Тестам API потрібна база даних. Запустіть її командою: docker compose up -d', { cause: error })
  } finally {
    await prisma.$disconnect()
  }
  execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' })
}
