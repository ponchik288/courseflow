import { useEditorState, type Editor } from '@tiptap/react'
import {
  Bold,
  CodeXml,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Quote,
  Redo2,
  Table as TableIcon,
  Underline,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { insertListing, insertTable } from './extensions'

function ToolButton({
  label,
  icon: Icon,
  active,
  disabled,
  onClick,
}: {
  label: string
  icon: LucideIcon
  active?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`grid size-8 shrink-0 place-items-center rounded-md transition-colors disabled:opacity-40 ${
        active ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-sunken hover:text-fg'
      }`}
    >
      <Icon size={16} aria-hidden="true" />
    </button>
  )
}

function TextAction({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-8 shrink-0 rounded-md px-2 text-xs font-semibold text-muted transition-colors hover:bg-sunken hover:text-fg"
    >
      {children}
    </button>
  )
}

const Divider = () => <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />

export function Toolbar({
  editor,
  uploading,
  onPickImage,
  onCite,
}: {
  editor: Editor
  uploading: boolean
  onPickImage: (file: File) => void
  /** Відкриває вибір джерел для посилання. */
  onCite: () => void
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  // Панель перемальовується лише тоді, коли змінюється щось із цього списку, а не на кожне натискання клавіші.
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      underline: current.isActive('underline'),
      bulletList: current.isActive('bulletList'),
      orderedList: current.isActive('orderedList'),
      inTable: current.isActive('table'),
      citation: current.isActive('citation'),
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  })

  const chain = () => editor.chain().focus()

  return (
    <div role="toolbar" aria-label="Форматування тексту" className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5">
      <ToolButton label="Жирний (Ctrl+B)" icon={Bold} active={state.bold} onClick={() => chain().toggleBold().run()} />
      <ToolButton label="Курсив (Ctrl+I)" icon={Italic} active={state.italic} onClick={() => chain().toggleItalic().run()} />
      <ToolButton
        label="Підкреслений (Ctrl+U)"
        icon={Underline}
        active={state.underline}
        onClick={() => chain().toggleUnderline().run()}
      />
      <Divider />
      <ToolButton
        label="Маркований список"
        icon={List}
        active={state.bulletList}
        onClick={() => chain().toggleBulletList().run()}
      />
      <ToolButton
        label="Нумерований список"
        icon={ListOrdered}
        active={state.orderedList}
        onClick={() => chain().toggleOrderedList().run()}
      />
      <Divider />
      <ToolButton
        label={state.citation ? 'Змінити посилання на джерело' : 'Посилання на джерело'}
        icon={Quote}
        active={state.citation}
        onClick={onCite}
      />
      <ToolButton label="Вставити таблицю з підписом" icon={TableIcon} onClick={() => insertTable(editor)} />
      <ToolButton
        label="Вставити рисунок з підписом"
        icon={ImagePlus}
        disabled={uploading}
        onClick={() => fileInput.current?.click()}
      />
      <ToolButton label="Вставити лістинг з підписом" icon={CodeXml} onClick={() => insertListing(editor)} />
      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg"
        className="hidden"
        aria-label="Файл зображення для рисунка"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) onPickImage(file)
          // Скидаємо вибір, щоб той самий файл можна було вставити ще раз.
          event.target.value = ''
        }}
      />
      <Divider />
      <ToolButton label="Скасувати (Ctrl+Z)" icon={Undo2} disabled={!state.canUndo} onClick={() => chain().undo().run()} />
      <ToolButton label="Повторити (Ctrl+Y)" icon={Redo2} disabled={!state.canRedo} onClick={() => chain().redo().run()} />

      {state.inTable && (
        <>
          <Divider />
          <TextAction onClick={() => chain().addRowAfter().run()}>+ рядок</TextAction>
          <TextAction onClick={() => chain().addColumnAfter().run()}>+ стовпець</TextAction>
          <TextAction onClick={() => chain().deleteRow().run()}>− рядок</TextAction>
          <TextAction onClick={() => chain().deleteColumn().run()}>− стовпець</TextAction>
          <TextAction onClick={() => chain().deleteTable().run()}>Видалити таблицю</TextAction>
        </>
      )}
    </div>
  )
}
