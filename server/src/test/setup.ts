import { testDatabaseUrl } from './env'

// Виконується в кожному процесі з тестами до імпорту застосунку,
// тому клієнт Prisma одразу підключається до тестової схеми.
process.env.DATABASE_URL = testDatabaseUrl()
process.env.JWT_SECRET ??= 'test-secret'
