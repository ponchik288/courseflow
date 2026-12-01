import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { createApp } from '../app'

export const app = createApp()

export type Agent = ReturnType<typeof request.agent>

/**
 * Реєструє нового користувача й повертає клієнт, що зберігає його cookie.
 * Кожен тест працює під власним користувачем, тому тести не бачать даних одне одного
 * і можуть виконуватися паралельно.
 */
export async function signUp(name = 'Тестовий Студент'): Promise<Agent> {
  const agent = request.agent(app)
  await agent
    .post('/api/auth/register')
    .send({ name, email: `user-${randomUUID()}@example.test`, password: 'correct-horse-battery' })
    .expect(201)
  return agent
}

export interface OutlineNode {
  id: string
  kind: string
  title: string
  number: string | null
  weight: number
  completed: boolean
  progress: number
  charCount: number
  children: OutlineNode[]
}

/** Створює роботу й повертає її ідентифікатор. */
export async function createProject(agent: Agent, fields: Record<string, unknown> = {}): Promise<string> {
  const res = await agent
    .post('/api/projects')
    .send({ topic: 'Розробка програми для підтримки написання курсової', ...fields })
    .expect(201)
  return res.body.project.id
}

export async function getOutline(agent: Agent, projectId: string): Promise<OutlineNode[]> {
  const res = await agent.get(`/api/projects/${projectId}`).expect(200)
  return res.body.project.outline
}

/** Усі вузли структури в порядку читання. */
export function flatten(nodes: OutlineNode[]): OutlineNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)])
}

export const text = (value: string) => ({ type: 'text', text: value })
export const paragraph = (value: string) => ({ type: 'paragraph', content: [text(value)] })
export const caption = (kind: 'figure' | 'table' | 'listing', title: string) => ({
  type: 'caption',
  attrs: { kind },
  content: [text(title)],
})
export const doc = (...content: unknown[]) => ({ type: 'doc', content })
