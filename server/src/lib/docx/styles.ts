import { AlignmentType, LevelFormat, type INumberingOptions, type IStylesOptions } from 'docx'
import { PROFILE } from './profile'

/** Ідентифікатори стилів абзаців у документі. */
export const STYLE = {
  /** Основний текст: за шириною, з абзацним відступом, інтервал 1,5. */
  body: 'Body',
  /** Рядок по центру без відступу: титульна сторінка, заголовок змісту. */
  centered: 'Centered',
  figure: 'Figure',
  figureCaption: 'FigureCaption',
  /** Підпис над таблицею або лістингом. */
  objectCaption: 'ObjectCaption',
  code: 'Code',
  tableText: 'TableText',
} as const

/** Списки: назви нумерацій і крок відступу між рівнями (0,7 см). */
export const LIST = { dash: 'dash-list', decimal: 'decimal-list', step: 397 } as const

const SINGLE = 240
const black = '000000'
const run = { font: PROFILE.font, size: PROFILE.fontSize, color: black }

/** Заголовок підрозділу: з абзацного відступу, жирним, не відривається від тексту після нього. */
const subheading = {
  run: { ...run, bold: true },
  paragraph: {
    alignment: AlignmentType.JUSTIFIED,
    indent: { firstLine: PROFILE.indent },
    spacing: { line: PROFILE.lineSpacing, before: PROFILE.lineSpacing, after: PROFILE.lineSpacing / 2 },
    keepNext: true,
  },
}

/** Рядок змісту: без абзацного відступу; вкладені рівні зсунуто праворуч. */
const tocLevel = (level: number) => ({
  id: `TOC${level}`,
  name: `toc ${level}`,
  basedOn: 'Normal',
  next: 'Normal',
  run,
  paragraph: {
    alignment: AlignmentType.LEFT,
    indent: { left: (level - 1) * 284 },
    spacing: { line: PROFILE.lineSpacing, before: 0, after: 0 },
  },
})

export const styles: IStylesOptions = {
  default: {
    document: {
      run: { font: PROFILE.font, size: PROFILE.fontSize, language: { value: 'uk-UA' } },
      paragraph: { spacing: { line: PROFILE.lineSpacing, before: 0, after: 0 } },
    },
    // Заголовки структурних частин і розділів: по центру, жирним, з нової сторінки.
    heading1: {
      run: { ...run, bold: true },
      paragraph: {
        alignment: AlignmentType.CENTER,
        spacing: { line: PROFILE.lineSpacing, before: 0, after: PROFILE.lineSpacing },
        keepNext: true,
      },
    },
    heading2: subheading,
    heading3: subheading,
  },
  paragraphStyles: [
    {
      id: STYLE.body,
      name: 'Body',
      basedOn: 'Normal',
      quickFormat: true,
      paragraph: {
        alignment: AlignmentType.JUSTIFIED,
        indent: { firstLine: PROFILE.indent },
        spacing: { line: PROFILE.lineSpacing, before: 0, after: 0 },
      },
    },
    {
      id: STYLE.centered,
      name: 'Centered',
      basedOn: 'Normal',
      paragraph: { alignment: AlignmentType.CENTER, spacing: { line: PROFILE.lineSpacing, before: 0, after: 0 } },
    },
    {
      id: STYLE.figure,
      name: 'Figure',
      basedOn: 'Normal',
      // Рисунок не відривається від підпису під ним.
      paragraph: { alignment: AlignmentType.CENTER, keepNext: true, spacing: { line: SINGLE, before: 120, after: 0 } },
    },
    {
      id: STYLE.figureCaption,
      name: 'Figure Caption',
      basedOn: 'Normal',
      paragraph: { alignment: AlignmentType.CENTER, spacing: { line: PROFILE.lineSpacing, before: 0, after: 120 } },
    },
    {
      id: STYLE.objectCaption,
      name: 'Object Caption',
      basedOn: 'Normal',
      // Підпис не відривається від таблиці чи лістингу під ним.
      paragraph: { alignment: AlignmentType.LEFT, keepNext: true, spacing: { line: PROFILE.lineSpacing, before: 120, after: 0 } },
    },
    {
      id: STYLE.code,
      name: 'Code',
      basedOn: 'Normal',
      run: { font: PROFILE.codeFont, size: PROFILE.codeSize },
      paragraph: { alignment: AlignmentType.LEFT, spacing: { line: SINGLE, before: 0, after: 0 } },
    },
    {
      id: STYLE.tableText,
      name: 'Table Text',
      basedOn: 'Normal',
      paragraph: { alignment: AlignmentType.LEFT, spacing: { line: SINGLE, before: 0, after: 0 } },
    },
    tocLevel(1),
    tocLevel(2),
    tocLevel(3),
  ],
}

const LEVELS = [0, 1, 2]
const levelIndent = (level: number) => ({
  paragraph: { indent: { left: PROFILE.indent + LIST.step * (level + 1), hanging: LIST.step } },
})

export const numbering: INumberingOptions = {
  config: [
    {
      // Маркований список: тире, як заведено в українських наукових текстах.
      reference: LIST.dash,
      levels: LEVELS.map((level) => ({
        level,
        format: LevelFormat.BULLET,
        text: '–',
        alignment: AlignmentType.LEFT,
        style: levelIndent(level),
      })),
    },
    {
      reference: LIST.decimal,
      levels: LEVELS.map((level) => ({
        level,
        format: LevelFormat.DECIMAL,
        text: `%${level + 1}.`,
        alignment: AlignmentType.LEFT,
        style: levelIndent(level),
      })),
    },
  ],
}
