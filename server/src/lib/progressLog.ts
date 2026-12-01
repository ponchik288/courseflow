import { prisma } from '../db'
import { localDay } from './days'
import { exactProgress } from './outline'

/** Поля розділу, з яких будується структура й рахується готовність. */
export const progressSelect = {
  id: true,
  parentId: true,
  kind: true,
  title: true,
  position: true,
  weight: true,
  completed: true,
  charCount: true,
} as const

/**
 * Записує в журнал готовність роботи на сьогодні. Викликається після кожної зміни,
 * що впливає на готовність: збереження тексту, позначки «завершено», зміни структури чи ваг.
 * На день припадає один запис, тому повторні виклики лише оновлюють його.
 */
export async function recordProgress(projectId: string, now: Date = new Date()): Promise<void> {
  const [project, sections] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId }, select: { targetPages: true } }),
    prisma.section.findMany({ where: { projectId }, select: progressSelect }),
  ])
  if (!project) return
  const progress = Math.round(exactProgress(sections, project.targetPages) * 10) / 10
  const chars = sections.reduce((sum, section) => sum + section.charCount, 0)
  const day = localDay(now)
  await prisma.progressEntry.upsert({
    where: { projectId_day: { projectId, day } },
    create: { projectId, day, progress, chars },
    update: { progress, chars },
  })
}
