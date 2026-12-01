import { Image } from '@tiptap/extension-image'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { Placeholder } from '@tiptap/extensions'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Selection } from '@tiptap/pm/state'
import { mergeAttributes, Node as TiptapNode, type Editor, type JSONContent } from '@tiptap/react'
import { StarterKit } from '@tiptap/starter-kit'
import type { CaptionCounts, CaptionKind } from '../api'
import { Citation } from './citation'

const CELL_CONTENT = '(paragraph | bulletList | orderedList)+'

const CAPTION_PLACEHOLDERS: Record<CaptionKind, string> = {
  figure: 'назва рисунка',
  table: 'назва таблиці',
  listing: 'назва лістингу',
}

/**
 * Підпис до рисунка, таблиці або лістингу. У документі зберігається лише назва,
 * а слово «Рис.» і номер домальовує CSS-лічильник, тому після вставлення чи видалення
 * елемента вся нумерація оновлюється сама. За вимогами підпис рисунка стоїть під ним,
 * а підписи таблиці й лістингу — над ними.
 */
export const Caption = TiptapNode.create({
  name: 'caption',
  group: 'block',
  content: 'inline*',
  defining: true,

  addAttributes() {
    return {
      kind: {
        default: 'figure',
        parseHTML: (element) => element.getAttribute('data-caption'),
        renderHTML: (attributes) => ({ 'data-caption': attributes.kind }),
      },
    }
  },

  parseHTML() {
    // Пріоритет вищий за звичайний абзац, інакше <p data-caption> розпізнавався б як абзац.
    return [{ tag: 'p[data-caption]', priority: 60 }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['p', mergeAttributes(HTMLAttributes), 0]
  },

  addKeyboardShortcuts() {
    return {
      // Enter у підписі не ділить його на два підписи, а переводить курсор до наступного блоку.
      Enter: ({ editor }) => {
        const { $from } = editor.state.selection
        if ($from.parent.type.name !== this.name) return false
        const after = $from.after()
        return editor.commands.command(({ tr, dispatch }) => {
          if (dispatch) dispatch(tr.setSelection(Selection.near(tr.doc.resolve(after))).scrollIntoView())
          return true
        })
      },
    }
  },
})

/**
 * Набір розширень редактора. Заголовки вимкнено навмисно: рівні заголовків задає
 * структура роботи, інакше нумерація підрозділів розійшлася б із текстом.
 */
export const editorExtensions = [
  StarterKit.configure({
    heading: false,
    blockquote: false,
    horizontalRule: false,
    strike: false,
    code: false,
    link: { openOnClick: false, autolink: true },
  }),
  Caption,
  Citation,
  Image.configure({ allowBase64: false }),
  Table.configure({ resizable: false }),
  TableRow,
  // У клітинках дозволено лише текст і списки: вкладені таблиці, рисунки чи лістинги
  // зламали б нумерацію підписів і не мають відповідника в оформленні курсової.
  TableHeader.extend({ content: CELL_CONTENT }),
  TableCell.extend({ content: CELL_CONTENT }),
  Placeholder.configure({
    showOnlyCurrent: false,
    placeholder: ({ node, editor }) => {
      if (node.type.name === 'caption') return CAPTION_PLACEHOLDERS[node.attrs.kind as CaptionKind]
      return editor.isEmpty ? 'Почніть писати текст розділу…' : ''
    },
  }),
]

/** Ставить курсор у щойно вставлений порожній підпис, щоб одразу ввести назву. */
function focusNewCaption(editor: Editor, kind: CaptionKind) {
  let target: number | null = null
  const cursor = editor.state.selection.from
  editor.state.doc.descendants((node, pos) => {
    const emptyCaption = node.type.name === 'caption' && node.attrs.kind === kind && node.content.size === 0
    if (emptyCaption && pos <= cursor) target = pos
  })
  if (target !== null) editor.commands.focus(target + 1)
}

/** Обʼєкт, що стоїть одразу після підпису відповідного виду. */
const CAPTIONED_AFTER: Record<string, string> = { table: 'table', listing: 'codeBlock' }

/** Чи утворюють два сусідні блоки пару «підпис + обʼєкт», яку не можна розривати. */
function isCaptionPair(first: ProseMirrorNode, second: ProseMirrorNode): boolean {
  if (first.type.name === 'caption') return second.type.name === CAPTIONED_AFTER[first.attrs.kind]
  return first.type.name === 'image' && second.type.name === 'caption' && second.attrs.kind === 'figure'
}

/**
 * Вставляє блоки на верхньому рівні тексту. Якщо курсор стоїть у клітинці таблиці,
 * списку чи підписі, новий елемент стає після цього блоку, а не всередині нього,
 * і ніколи не потрапляє між підписом та його таблицею, лістингом чи рисунком.
 * Порожній абзац, у якому стоїть курсор, замінюється вставленим вмістом.
 */
function insertAtTopLevel(editor: Editor, content: JSONContent[]) {
  const { doc, selection } = editor.state
  const { $from } = selection
  // Блок верхнього рівня, в якому стоїть курсор або який виділено цілком (наприклад, рисунок).
  const index = $from.index(0)
  const block = doc.maybeChild(index)
  if (!block) return editor.chain().focus().insertContent(content).run()

  const start = $from.depth === 0 ? $from.pos : $from.before(1)
  let end = start + block.nodeSize
  if (block.type.name === 'paragraph' && block.content.size === 0) {
    return editor.chain().focus().insertContentAt({ from: start, to: end }, content).run()
  }
  const next = doc.maybeChild(index + 1)
  if (next && isCaptionPair(block, next)) end += next.nodeSize
  return editor.chain().focus().insertContentAt(end, content).run()
}

/** Таблиця 3×3 з рядком заголовків і підписом над нею. */
export function insertTable(editor: Editor) {
  const cell = (type: 'tableHeader' | 'tableCell'): JSONContent => ({ type, content: [{ type: 'paragraph' }] })
  const row = (type: 'tableHeader' | 'tableCell'): JSONContent => ({
    type: 'tableRow',
    content: [cell(type), cell(type), cell(type)],
  })
  insertAtTopLevel(editor, [
    { type: 'caption', attrs: { kind: 'table' } },
    { type: 'table', content: [row('tableHeader'), row('tableCell'), row('tableCell')] },
  ])
  focusNewCaption(editor, 'table')
}

/** Фрагмент коду з підписом над ним. */
export function insertListing(editor: Editor) {
  insertAtTopLevel(editor, [{ type: 'caption', attrs: { kind: 'listing' } }, { type: 'codeBlock' }])
  focusNewCaption(editor, 'listing')
}

/** Зображення з підписом під ним. */
export function insertFigure(editor: Editor, src: string) {
  insertAtTopLevel(editor, [
    { type: 'image', attrs: { src } },
    { type: 'caption', attrs: { kind: 'figure' } },
  ])
  focusNewCaption(editor, 'figure')
}

/** Скільки підписів кожного виду є в поточному документі. */
export function countCaptions(editor: Editor): CaptionCounts {
  const counts: CaptionCounts = { figure: 0, table: 0, listing: 0 }
  editor.state.doc.descendants((node) => {
    if (node.type.name === 'caption' && node.attrs.kind in counts) counts[node.attrs.kind as CaptionKind] += 1
  })
  return counts
}
