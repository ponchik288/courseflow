import { execSync } from 'node:child_process'
import path from 'node:path'
import { PrismaClient } from '@prisma/client'
import { testDatabaseUrl } from './env'

/*
 * Сервер для наскрізних тестів (тека e2e). Працює на окремій схемі бази даних,
 * яку щоразу створює заново, і віддає зібраний клієнт, тож тести перевіряють
 * застосунок у тому ж вигляді, в якому він запускається в Docker.
 * Порт і адресу заглушки Crossref задає Playwright через змінні PORT і CROSSREF_URL.
 */

const SCHEMA = 'courseflow_e2e'
const url = testDatabaseUrl(SCHEMA)

const prisma = new PrismaClient({ datasources: { db: { url } } })
await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`)
await prisma.$disconnect()
execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: url }, stdio: 'inherit' })

// Змінні мають бути задані до завантаження застосунку: клієнт Prisma читає адресу бази під час створення.
process.env.DATABASE_URL = url
process.env.JWT_SECRET ??= 'courseflow-e2e-secret'
process.env.CLIENT_DIST = path.resolve('../client/dist')
await import('../index')
