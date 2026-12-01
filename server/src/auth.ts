import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'

const COOKIE = 'cf_session'
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

function secret(): string {
  const value = process.env.JWT_SECRET
  if (!value) throw new Error('JWT_SECRET is not set')
  return value
}

export function startSession(res: Response, userId: string) {
  const token = jwt.sign({ sub: userId }, secret(), { expiresIn: '7d' })
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    // Вмикається, коли застосунок розміщено за HTTPS; локально він працює за HTTP.
    secure: process.env.COOKIE_SECURE === 'true',
    maxAge: WEEK_MS,
  })
}

export function endSession(res: Response) {
  res.clearCookie(COOKIE)
}

export function readUserId(req: Request): string | null {
  const token = req.cookies?.[COOKIE]
  if (!token) return null
  try {
    const payload = jwt.verify(token, secret())
    return typeof payload === 'object' && typeof payload.sub === 'string' ? payload.sub : null
  } catch {
    return null
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const userId = readUserId(req)
  if (!userId) {
    res.status(401).json({ error: 'Потрібна авторизація' })
    return
  }
  res.locals.userId = userId
  next()
}
