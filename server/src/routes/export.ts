import type { Prisma } from '@prisma/client'
import { Router } from 'express'
import { layoutDocument } from 'docx/layout'
import { z } from 'zod'
import { prisma } from '../db'
import { numberSources } from '../lib/citations'
import { analyzeContent, isDocument } from '../lib/content'
import { buildDocument, renderDocx, type ExportInput } from '../lib/docx/document'
import { PROFILE_RULES } from '../lib/docx/profile'
import { progressSelect, recordProgress } from '../lib/progressLog'
import { formatReference } from '../lib/reference'
import { findAbbreviations, reviewProject, type Finding } from '../lib/review'

const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

const sectionSelect = {
  ...progressSelect,
  content: true,
  figureCount: true,
  tableCount: true,
  listingCount: true,
  citedSources: true,
} as const

interface ContentNode {
  type?: string
  attrs?: Record<string, unknown>
  content?: ContentNode[]
}

/** Ідентифікатори зображень, які справді використано в тексті: лише їх потрібно читати з бази. */
function usedImages(sections: { content: unknown }[]): string[] {
  const ids = new Set<string>()
  const visit = (node: ContentNode) => {
    if (node.type === 'image') ids.add(String(node.attrs?.src ?? '').split('/').pop() ?? '')
    node.content?.forEach(visit)
  }
  for (const section of sections) if (isDocument(section.content)) visit(section.content as ContentNode)
  return [...ids].filter(Boolean)
}

async function loadProject(projectId: string) {
  const [project, sections, sources] = await Promise.all([
    prisma.project.findUniqueOrThrow({ where: { id: projectId } }),
    prisma.section.findMany({ where: { projectId }, select: sectionSelect }),
    prisma.source.findMany({ where: { projectId } }),
  ])
  return { project, sections, sources }
}

type Loaded = Awaited<ReturnType<typeof loadProject>>

const review = ({ project, sections, sources }: Loaded): Finding[] => reviewProject({ project, sections, sources })

const summary = (findings: Finding[]) => ({
  errors: findings.filter((finding) => finding.severity === 'error').length,
  warnings: findings.filter((finding) => finding.severity === 'warning').length,
  notes: findings.filter((finding) => finding.severity === 'note').length,
})

async function exportInput({ project, sections, sources }: Loaded): Promise<ExportInput> {
  const images = await prisma.image.findMany({
    where: { projectId: project.id, id: { in: usedImages(sections) } },
    select: { id: true, mime: true, data: true },
  })
  return {
    project: { ...project, year: project.year ?? (project.deadline ?? new Date()).getUTCFullYear() },
    sections,
    sources: numberSources(sources, sections, project.sourceOrder).map((source) => ({
      id: source.id,
      reference: formatReference(source),
    })),
    images: new Map(images.map((image) => [image.id, { mime: image.mime, data: image.data }])),
  }
}

/** Назва файлу: «Курсова робота – Прізвище.docx». */
function fileName(project: Loaded['project']): string {
  const kind = { COURSEWORK: 'Курсова робота', BACHELOR: 'Бакалаврська робота', MASTER: 'Магістерська робота' }[project.type]
  const surname = project.student.trim().split(/\s+/)[0]
  return `${kind}${surname ? ` – ${surname}` : ''}.docx`
}

/**
 * Перевірка готовності та експорт однієї роботи. Підключається після перевірки,
 * що робота належить поточному користувачеві.
 */
export const exportRouter = Router({ mergeParams: true })

/** Зауваження автоматичної перевірки за вимогами до курсової. */
exportRouter.get('/review', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const findings = review(await loadProject(projectId))
  res.json({ findings, summary: summary(findings) })
})

/** Додає знайдені в тексті скорочення до переліку умовних позначень: по рядку «API – » на кожне. */
exportRouter.post('/review/glossary', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const { terms } = z.object({ terms: z.array(z.string().trim().min(2).max(20)).min(1).max(50) }).parse(req.body)
  const glossary = await prisma.section.findFirst({
    where: { projectId, kind: 'GLOSSARY' },
    select: { id: true, content: true },
  })
  if (!glossary) {
    res.status(404).json({ error: 'У роботі немає переліку умовних позначень' })
    return
  }
  const doc = isDocument(glossary.content) ? (glossary.content as ContentNode) : { type: 'doc', content: [] }
  const known = new Set(findAbbreviations(JSON.stringify(doc)))
  const fresh = [...new Set(terms)].filter((term) => !known.has(term))
  const content = {
    ...doc,
    content: [
      ...(doc.content ?? []),
      ...fresh.map((term) => ({ type: 'paragraph', content: [{ type: 'text', text: `${term} – ` }] })),
    ],
  }
  await prisma.section.update({
    where: { id: glossary.id },
    data: { content: content as Prisma.InputJsonValue, ...analyzeContent(content) },
  })
  await recordProgress(projectId)
  res.json({ added: fresh.length, sectionId: glossary.id })
})

/** Дані сторінки експорту: поля титульної сторінки, стан перевірки, обсяг документа і профіль оформлення. */
exportRouter.get('/export', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const loaded = await loadProject(projectId)
  const input = await exportInput(loaded)
  // Кількість сторінок дає та сама розкладка, з якої беруться номери сторінок у змісті.
  const layout = layoutDocument(buildDocument(input), { guess: true })
  res.json({
    fileName: fileName(loaded.project),
    pages: layout.pages.length,
    review: summary(review(loaded)),
    rules: PROFILE_RULES,
  })
})

exportRouter.get('/export/docx', async (req, res) => {
  const { id: projectId } = req.params as { id: string }
  const loaded = await loadProject(projectId)
  const buffer = await renderDocx(await exportInput(loaded))
  res.setHeader('Content-Type', DOCX_TYPE)
  // Кирилична назва файлу передається за RFC 5987; латинська лишається запасною для старих клієнтів.
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="coursework.docx"; filename*=UTF-8''${encodeURIComponent(fileName(loaded.project))}`,
  )
  res.send(buffer)
})
