import cookieParser from 'cookie-parser'
import express, { type NextFunction, type Request, type Response } from 'express'
import { ZodError } from 'zod'
import { authRouter } from './routes/auth'
import { projectsRouter } from './routes/projects'

export function createApp() {
  const app = express()
  app.use(express.json({ limit: '2mb' }))
  app.use(cookieParser())

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true })
  })
  app.use('/api/auth', authRouter)
  app.use('/api/projects', projectsRouter)

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Не знайдено' })
  })

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({ error: err.issues[0]?.message ?? 'Некоректні дані' })
      return
    }
    // Помилки розбору тіла запиту (завеликий файл, пошкоджений JSON) мають власний код 4xx.
    const status = typeof err === 'object' && err !== null && 'status' in err ? Number(err.status) : 500
    if (status === 413) {
      res.status(413).json({ error: 'Файл завеликий: дозволено до 5 МБ' })
      return
    }
    if (status >= 400 && status < 500) {
      res.status(status).json({ error: 'Некоректний запит' })
      return
    }
    console.error(err)
    res.status(500).json({ error: 'Внутрішня помилка сервера' })
  })

  return app
}
