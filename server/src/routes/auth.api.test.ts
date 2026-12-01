import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { app, signUp } from '../test/helpers'

const newEmail = () => `user-${randomUUID()}@example.test`

describe('реєстрація та вхід', () => {
  it('реєструє користувача, відкриває сесію й не повертає пароль', async () => {
    const agent = request.agent(app)
    const email = newEmail()
    const res = await agent.post('/api/auth/register').send({ name: 'Олена', email, password: 'long-enough-password' })

    expect(res.status).toBe(201)
    expect(res.body.user).toEqual({ id: expect.any(String), name: 'Олена', email })
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/)

    const me = await agent.get('/api/auth/me')
    expect(me.body.user.email).toBe(email)
  })

  it('не дозволяє зареєструвати ту саму пошту вдруге, навіть з іншим регістром літер', async () => {
    const email = newEmail()
    await request(app).post('/api/auth/register').send({ name: 'Перший', email, password: 'long-enough-password' })
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Другий', email: email.toUpperCase(), password: 'long-enough-password' })

    expect(res.status).toBe(409)
  })

  it('відхиляє короткий пароль і некоректну пошту зі зрозумілим повідомленням', async () => {
    const short = await request(app).post('/api/auth/register').send({ name: 'Олена', email: newEmail(), password: '123' })
    expect(short.status).toBe(400)
    expect(short.body.error).toMatch(/8 символів/)

    const badEmail = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Олена', email: 'не пошта', password: 'long-enough-password' })
    expect(badEmail.status).toBe(400)
  })

  it('входить з правильним паролем і відмовляє з неправильним', async () => {
    const email = newEmail()
    await request(app).post('/api/auth/register').send({ name: 'Олена', email, password: 'long-enough-password' })

    const wrong = await request(app).post('/api/auth/login').send({ email, password: 'wrong-password' })
    expect(wrong.status).toBe(401)

    const agent = request.agent(app)
    const ok = await agent.post('/api/auth/login').send({ email, password: 'long-enough-password' })
    expect(ok.status).toBe(200)
    expect((await agent.get('/api/auth/me')).body.user.email).toBe(email)
  })

  it('без сесії повертає user: null, а захищені маршрути відповідають 401', async () => {
    const me = await request(app).get('/api/auth/me')
    expect(me.status).toBe(200)
    expect(me.body.user).toBeNull()

    expect((await request(app).get('/api/projects')).status).toBe(401)
  })

  it('після виходу сесія більше не діє', async () => {
    const agent = await signUp()
    await agent.post('/api/auth/logout').expect(204)

    expect((await agent.get('/api/auth/me')).body.user).toBeNull()
    expect((await agent.get('/api/projects')).status).toBe(401)
  })
})
