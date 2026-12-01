import bcrypt from 'bcryptjs'
import { Router } from 'express'
import { z } from 'zod'
import { endSession, readUserId, startSession } from '../auth'
import { prisma } from '../db'

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Вкажіть імʼя'),
  email: z.email('Некоректна електронна пошта').transform((v) => v.toLowerCase()),
  password: z.string().min(8, 'Пароль має містити щонайменше 8 символів'),
})

const loginSchema = z.object({
  email: z.email('Некоректна електронна пошта').transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Введіть пароль'),
})

const publicUser = { id: true, name: true, email: true } as const

export const authRouter = Router()

authRouter.post('/register', async (req, res) => {
  const data = registerSchema.parse(req.body)
  const exists = await prisma.user.findUnique({ where: { email: data.email } })
  if (exists) {
    res.status(409).json({ error: 'Користувач із такою поштою вже існує' })
    return
  }
  const user = await prisma.user.create({
    data: {
      name: data.name,
      email: data.email,
      passwordHash: await bcrypt.hash(data.password, 10),
    },
    select: publicUser,
  })
  startSession(res, user.id)
  res.status(201).json({ user })
})

authRouter.post('/login', async (req, res) => {
  const data = loginSchema.parse(req.body)
  const user = await prisma.user.findUnique({ where: { email: data.email } })
  if (!user || !(await bcrypt.compare(data.password, user.passwordHash))) {
    res.status(401).json({ error: 'Неправильна пошта або пароль' })
    return
  }
  startSession(res, user.id)
  res.json({ user: { id: user.id, name: user.name, email: user.email } })
})

authRouter.post('/logout', (_req, res) => {
  endSession(res)
  res.status(204).end()
})

// Відсутність сесії тут не помилка, а звичайна відповідь: головну сторінку й форму входу
// відкривають і без авторизації, тому повертаємо user: null замість статусу 401.
authRouter.get('/me', async (req, res) => {
  const userId = readUserId(req)
  const user = userId
    ? await prisma.user.findUnique({ where: { id: userId }, select: publicUser })
    : null
  res.json({ user })
})
