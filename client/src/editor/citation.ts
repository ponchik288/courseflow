import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { mergeAttributes, Node as TiptapNode, type Editor } from '@tiptap/react'
import type { CitationContext } from '../api'
import { citationLabel, citationNumbers, hasMissingSource } from './citationNumbers'

interface CitationStorage {
  context: CitationContext
}

declare module '@tiptap/core' {
  interface Storage {
    citation: CitationStorage
  }
}

const citationKey = new PluginKey('citationLabels')

/**
 * Посилання на джерело в тексті. У документі зберігаються лише ідентифікатори джерел
 * і сторінки; номер у квадратних дужках обчислюється під час показу, тому після
 * додавання, видалення чи перестановки посилань уся нумерація оновлюється сама.
 */
export const Citation = TiptapNode.create<Record<string, never>, CitationStorage>({
  name: 'citation',
  group: 'inline',
  inline: true,
  atom: true,

  addStorage() {
    return { context: { mode: 'CITATION', before: [], rest: [] } }
  },

  addAttributes() {
    return {
      sourceIds: {
        default: [] as string[],
        parseHTML: (element) => (element.getAttribute('data-sources') ?? '').split(',').filter(Boolean),
        renderHTML: (attributes) => ({ 'data-sources': (attributes.sourceIds as string[]).join(',') }),
      },
      pages: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-pages') ?? '',
        renderHTML: (attributes) => (attributes.pages ? { 'data-pages': attributes.pages as string } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-citation]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes({ 'data-citation': '' }, HTMLAttributes)]
  },

  addProseMirrorPlugins() {
    const storage = this.storage
    return [
      new Plugin({
        key: citationKey,
        props: {
          // Підпис «[3]» додається до вузла як атрибут data-label, а показує його CSS.
          // Декорації перераховуються після кожної зміни документа.
          decorations(state) {
            const citations: { from: number; to: number; sourceIds: string[]; pages: string }[] = []
            const citedHere: string[] = []
            state.doc.descendants((node, pos) => {
              if (node.type.name !== 'citation') return
              const sourceIds = node.attrs.sourceIds as string[]
              citations.push({ from: pos, to: pos + node.nodeSize, sourceIds, pages: node.attrs.pages as string })
              for (const id of sourceIds) if (!citedHere.includes(id)) citedHere.push(id)
            })
            const numbers = citationNumbers(storage.context, citedHere)
            return DecorationSet.create(
              state.doc,
              citations.map(({ from, to, sourceIds, pages }) =>
                Decoration.node(from, to, {
                  'data-label': citationLabel(sourceIds, pages, numbers),
                  ...(hasMissingSource(sourceIds, numbers) ? { 'data-broken': 'true' } : {}),
                }),
              ),
            )
          },
        },
      }),
    ]
  },
})

/** Передає редактору дані для нумерації й перемальовує підписи посилань. */
export function setCitationContext(editor: Editor, context: CitationContext) {
  editor.storage.citation.context = context
  editor.view.dispatch(editor.state.tr.setMeta(citationKey, true))
}

/** Атрибути посилання, на якому стоїть курсор, або null. */
export function selectedCitation(editor: Editor): { sourceIds: string[]; pages: string } | null {
  if (!editor.isActive('citation')) return null
  const attributes = editor.getAttributes('citation')
  return { sourceIds: attributes.sourceIds as string[], pages: (attributes.pages as string) ?? '' }
}

/**
 * Вставляє посилання в позицію курсора або замінює виділене посилання.
 * Перед новим посиланням ставиться нерозривний пробіл, щоб «[1]» не відірвалося
 * від попереднього слова під час перенесення рядка.
 */
export function insertCitation(editor: Editor, sourceIds: string[], pages: string) {
  const node = { type: 'citation', attrs: { sourceIds, pages: sourceIds.length === 1 ? pages.trim() : '' } }
  if (editor.isActive('citation')) {
    editor.chain().focus().insertContent(node).run()
    return
  }
  const { $from } = editor.state.selection
  const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 1), $from.parentOffset, undefined, '￼')
  const needsSpace = before !== '' && !/\s/.test(before)
  editor
    .chain()
    .focus()
    .insertContent(needsSpace ? [{ type: 'text', text: '\u00a0' }, node] : [node])
    .run()
}
