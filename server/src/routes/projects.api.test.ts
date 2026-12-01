import { describe, expect, it } from 'vitest'
import { createProject, flatten, getOutline, signUp } from '../test/helpers'

describe('роботи', () => {
  it('створює роботу з обовʼязковою структурою за вимогами', async () => {
    const agent = await signUp()
    const id = await createProject(agent, { deadline: '2026-12-14' })
    const outline = await getOutline(agent, id)

    expect(outline.map((node) => node.kind)).toEqual([
      'TITLE_PAGE',
      'ABSTRACT',
      'ABSTRACT_EN',
      'GLOSSARY',
      'CONTENTS',
      'INTRO',
      'CHAPTER',
      'CHAPTER',
      'CHAPTER',
      'CHAPTER',
      'CONCLUSION',
      'REPO_LINK',
      'SOURCES',
      'APPENDIX',
    ])
    const numbered = flatten(outline)
      .filter((node) => node.number)
      .map((node) => node.number)
    expect(numbered).toEqual(['1', '1.1', '1.2', '2', '2.1', '2.2', '3', '3.1', '3.2', '4', '4.1', '4.2', '4.3', '4.4', 'А'])
  })

  it('показує в списку лише роботи поточного користувача', async () => {
    const first = await signUp()
    const second = await signUp()
    await createProject(first, { topic: 'Робота першого студента' })
    await createProject(second, { topic: 'Робота другого студента' })

    const res = await first.get('/api/projects').expect(200)
    expect(res.body.projects.map((project: { topic: string }) => project.topic)).toEqual(['Робота першого студента'])
  })

  it('чужу роботу не видно, не змінити й не видалити: відповідь така сама, як для неіснуючої', async () => {
    const owner = await signUp()
    const stranger = await signUp()
    const id = await createProject(owner)

    expect((await stranger.get(`/api/projects/${id}`)).status).toBe(404)
    expect((await stranger.patch(`/api/projects/${id}`).send({ topic: 'Перехоплена робота' })).status).toBe(404)
    expect((await stranger.delete(`/api/projects/${id}`)).status).toBe(404)
    expect((await owner.get(`/api/projects/${id}`)).status).toBe(200)
  })

  it('часткове оновлення не чіпає полів, яких немає в запиті', async () => {
    const agent = await signUp()
    const id = await createProject(agent, {
      type: 'BACHELOR',
      university: 'ЛНУ імені Івана Франка',
      faculty: 'Електроніки та компʼютерних технологій',
      supervisor: 'Керівник Тестовий',
      deadline: '2026-12-14',
    })

    await agent.patch(`/api/projects/${id}`).send({ archived: true }).expect(200)

    const { project } = (await agent.get(`/api/projects/${id}`)).body
    expect(project).toMatchObject({
      archived: true,
      type: 'BACHELOR',
      university: 'ЛНУ імені Івана Франка',
      faculty: 'Електроніки та компʼютерних технологій',
      supervisor: 'Керівник Тестовий',
      deadline: '2026-12-14T00:00:00.000Z',
    })
  })

  it('відхиляє надто коротку тему', async () => {
    const agent = await signUp()
    const res = await agent.post('/api/projects').send({ topic: 'Тема' })
    expect(res.status).toBe(400)
  })

  it('видаляє роботу разом зі структурою', async () => {
    const agent = await signUp()
    const id = await createProject(agent)

    await agent.delete(`/api/projects/${id}`).expect(204)
    expect((await agent.get(`/api/projects/${id}`)).status).toBe(404)
  })

  it('рахує готовність за вагами завершених частин', async () => {
    const agent = await signUp()
    const id = await createProject(agent)
    const nodes = flatten(await getOutline(agent, id))
    const intro = nodes.find((node) => node.kind === 'INTRO')!
    const requirements = nodes.find((node) => node.number === '1.2')!

    await agent.patch(`/api/projects/${id}/sections/${intro.id}`).send({ completed: true }).expect(200)
    await agent.patch(`/api/projects/${id}/sections/${requirements.id}`).send({ completed: true }).expect(200)

    const { project } = (await agent.get(`/api/projects/${id}`)).body
    expect(project.progress).toBe(intro.weight + requirements.weight)
    expect(project.outline.find((node: { number: string | null }) => node.number === '1').progress).toBe(62)
  })
})
