import { useQuery, useQueryClient } from '@tanstack/react-query'
import { EditorContent, useEditor, useEditorState, type JSONContent } from '@tiptap/react'
import { Check, CloudOff, Lightbulb, LoaderCircle } from 'lucide-react'
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import {
  api,
  uploadImage,
  type CaptionCounts,
  type CaptionNumbering,
  type CitationContext,
  type OutlineNode,
  type SectionDetails,
  type SectionResponse,
} from '../api'
import { ErrorState, ErrorText, Skeleton } from '../components/ui'
import { plural } from '../format'
import { useSources, useToggleSection } from '../queries'
import { formatPages } from '../sections'
import { insertCitation, selectedCitation, setCitationContext } from './citation'
import { CitationDialog } from './CitationDialog'
import { countCaptions, editorExtensions, insertFigure } from './extensions'
import './paper.css'
import { Toolbar } from './Toolbar'
import { useAutosave, type SaveStatus } from './useAutosave'

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const CAPTION_KINDS = ['figure', 'table', 'listing'] as const

/** Заголовок розділу на аркуші в тому вигляді, який задають вимоги до оформлення. */
function sheetHeading(section: SectionDetails): { text: string; centered: boolean } {
  if (section.kind === 'SUBSECTION') return { text: `${section.number ?? ''} ${section.title}`.trim(), centered: false }
  if (section.kind === 'CHAPTER') return { text: `Розділ ${section.number}. ${section.title}`, centered: true }
  if (section.kind === 'APPENDIX') return { text: `Додаток ${section.number}. ${section.title}`, centered: true }
  return { text: section.title, centered: true }
}

/**
 * Змінні для CSS-лічильників підписів: номер розділу та кількість підписів,
 * що стоять у цьому розділі раніше. Єдину в усій роботі таблицю чи лістинг
 * вимоги приписують позначати без номера розділу: «Таблиця 1».
 */
function captionVariables(numbering: CaptionNumbering | null, local: CaptionCounts): CSSProperties {
  const prefix = numbering?.prefix ? `${numbering.prefix}.` : ''
  const variables: Record<string, string | number> = {}
  for (const kind of CAPTION_KINDS) {
    const single = kind !== 'figure' && (numbering?.elsewhere[kind] ?? 0) + local[kind] === 1
    variables[`--cf-${kind}-prefix`] = `"${single ? '' : prefix}"`
    variables[`--cf-${kind}-offset`] = single ? 0 : (numbering?.before[kind] ?? 0)
  }
  return variables as CSSProperties
}

function SaveBadge({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
  if (status === 'error') {
    return (
      <span role="alert" className="flex shrink-0 items-center gap-2 text-xs font-semibold text-danger">
        <CloudOff size={14} aria-hidden="true" />
        Не збережено
        <button type="button" onClick={onRetry} className="rounded-md border px-2 py-1 text-fg hover:bg-sunken">
          Зберегти ще раз
        </button>
      </span>
    )
  }
  return (
    <span role="status" className="flex shrink-0 items-center gap-1.5 px-1 text-xs text-muted">
      {status === 'saved' ? (
        <Check size={14} aria-hidden="true" />
      ) : (
        <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
      )}
      {status === 'saved' ? 'Збережено' : 'Зберігається…'}
    </span>
  )
}

function LoadedEditor({
  projectId,
  section,
  numbering,
  citations,
  node,
}: {
  projectId: string
  section: SectionDetails
  numbering: CaptionNumbering | null
  citations: CitationContext
  node: OutlineNode
}) {
  const queryClient = useQueryClient()
  const toggle = useToggleSection(projectId)
  const sources = useSources(projectId)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<unknown>(null)
  /** undefined — вікно посилань закрите; null — нове посилання; обʼєкт — редагування наявного. */
  const [citing, setCiting] = useState<{ sourceIds: string[]; pages: string } | null | undefined>(undefined)

  const autosave = useAutosave(async (content: JSONContent) => {
    await api(`/projects/${projectId}/sections/${section.id}`, { method: 'PATCH', body: { content } })
    // Обсяг розділу змінився: оновлюємо структуру, де він показаний.
    void queryClient.invalidateQueries({ queryKey: ['projects', projectId] })
  })

  const heading = sheetHeading(section)
  const editor = useEditor({
    extensions: editorExtensions,
    content: (section.content as JSONContent | null) ?? undefined,
    editorProps: {
      attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': `Текст: ${heading.text}` },
    },
    onUpdate: ({ editor: current }) => autosave.schedule(current.getJSON()),
  })

  const stats = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const { doc } = current.state
      return {
        chars: doc.textContent.length,
        words: doc.textBetween(0, doc.content.size, ' ', ' ').split(/\s+/).filter(Boolean).length,
        captions: countCaptions(current),
      }
    },
  })

  // Дані для нумерації приходять разом із розділом, але бібліотека могла змінитися, поки
  // розділ відкритий: видалені джерела прибираємо, нові додаємо в кінець списку.
  const citationContext = useMemo<CitationContext>(() => {
    const library = sources.data
    if (!library) return citations
    const alive = library.sources.map((source) => source.id)
    if (citations.mode === 'ALPHABET') return { mode: 'ALPHABET', before: [], rest: alive }
    const known = new Set([...citations.before, ...citations.rest])
    const exists = (id: string) => alive.includes(id)
    return {
      mode: 'CITATION',
      before: citations.before.filter(exists),
      rest: [...citations.rest.filter(exists), ...alive.filter((id) => !known.has(id))],
    }
  }, [citations, sources.data])

  useEffect(() => {
    setCitationContext(editor, citationContext)
  }, [editor, citationContext])

  async function onPickImage(file: File) {
    setUploadError(null)
    if (file.size > MAX_IMAGE_BYTES) {
      setUploadError(new Error('Файл завеликий: дозволено до 5 МБ'))
      return
    }
    setUploading(true)
    try {
      const image = await uploadImage(projectId, file)
      insertFigure(editor, image.url)
    } catch (error) {
      setUploadError(error)
    } finally {
      setUploading(false)
    }
  }

  const isLeaf = node.children.length === 0
  const completed = toggle.isPending ? !node.completed : node.completed

  return (
    <div className="min-w-0">
      {section.hint && (
        <aside aria-label="Підказка до розділу" className="mb-3 flex gap-3 rounded-xl border bg-surface px-4 py-3 text-sm">
          <Lightbulb size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
          <p>
            <span className="font-bold">Що тут писати. </span>
            {section.hint}
          </p>
        </aside>
      )}

      <div className="sticky top-16 z-10 mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-surface px-2 py-1.5 shadow-card">
        <Toolbar
          editor={editor}
          uploading={uploading}
          onPickImage={onPickImage}
          onCite={() => setCiting(selectedCitation(editor))}
        />
        <SaveBadge status={autosave.status} onRetry={() => void autosave.flush()} />
      </div>
      {uploadError !== null && (
        <div className="mb-3">
          <ErrorText error={uploadError} />
        </div>
      )}

      <div className="paper" style={captionVariables(numbering, stats.captions)}>
        <div className="paper-sheet">
          <h1 className="paper-heading" data-centered={heading.centered}>
            {heading.text}
          </h1>
          <EditorContent editor={editor} />
        </div>
      </div>

      <CitationDialog
        open={citing !== undefined}
        projectId={projectId}
        initial={citing ?? null}
        onClose={() => setCiting(undefined)}
        onInsert={(sourceIds, pages) => {
          insertCitation(editor, sourceIds, pages)
          setCiting(undefined)
        }}
      />

      <div className="mx-auto mt-4 flex max-w-[794px] flex-wrap items-center justify-between gap-3 text-sm text-muted">
        <p>
          {stats.words} {plural(stats.words, 'слово', 'слова', 'слів')} · {stats.chars}{' '}
          {plural(stats.chars, 'знак', 'знаки', 'знаків')}
          {stats.chars > 0 && ` · ${formatPages(stats.chars)}`}
        </p>
        {isLeaf && (
          <label className="flex cursor-pointer items-center gap-2 font-semibold text-fg">
            <input
              type="checkbox"
              className="size-4 accent-accent"
              checked={completed}
              onChange={() => toggle.mutate(node)}
            />
            Розділ завершено
          </label>
        )}
      </div>
    </div>
  )
}

/**
 * Редактор одного розділу. Текст завантажується заново щоразу, коли розділ відкривають
 * (gcTime: 0), щоб редактор ніколи не стартував із застарілої копії з кешу.
 */
export function SectionEditor({ projectId, node }: { projectId: string; node: OutlineNode }) {
  const detail = useQuery({
    queryKey: ['section', projectId, node.id],
    queryFn: () => api<SectionResponse>(`/projects/${projectId}/sections/${node.id}`),
    gcTime: 0,
  })

  if (detail.isPending) {
    return (
      <div role="status" className="mx-auto w-full max-w-[794px]">
        <Skeleton className="h-11 rounded-xl" />
        <Skeleton className="mt-4 h-[32rem] rounded-sm" />
        <span className="sr-only">Завантаження тексту розділу</span>
      </div>
    )
  }
  if (detail.isError) return <ErrorState error={detail.error} onRetry={() => detail.refetch()} />

  return (
    <LoadedEditor
      projectId={projectId}
      section={detail.data.section}
      numbering={detail.data.numbering}
      citations={detail.data.citations}
      node={node}
    />
  )
}
