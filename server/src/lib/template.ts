import type { SectionKind } from '@prisma/client'

export interface TemplateNode {
  kind: SectionKind
  title: string
  weight: number
  children?: TemplateNode[]
}

/**
 * Початкова структура курсової роботи. Ваги (у сумі 100) використовуються
 * у формулі прогресу; вага розділу з підрозділами ділиться між підрозділами.
 */
export const COURSEWORK_TEMPLATE: TemplateNode[] = [
  { kind: 'TITLE_PAGE', title: 'Титульна сторінка', weight: 2 },
  { kind: 'CONTENTS', title: 'Зміст', weight: 2 },
  { kind: 'INTRO', title: 'Вступ', weight: 10 },
  {
    kind: 'CHAPTER',
    title: 'Аналіз предметної області',
    weight: 0,
    children: [
      { kind: 'SUBSECTION', title: 'Постановка задачі', weight: 6 },
      { kind: 'SUBSECTION', title: 'Аналіз наявних рішень', weight: 8 },
      { kind: 'SUBSECTION', title: 'Формування вимог', weight: 6 },
    ],
  },
  {
    kind: 'CHAPTER',
    title: 'Проєктування системи',
    weight: 0,
    children: [
      { kind: 'SUBSECTION', title: 'Архітектура', weight: 10 },
      { kind: 'SUBSECTION', title: 'Проєктування бази даних', weight: 10 },
    ],
  },
  {
    kind: 'CHAPTER',
    title: 'Програмна реалізація',
    weight: 0,
    children: [
      { kind: 'SUBSECTION', title: 'Реалізація клієнтської частини', weight: 10 },
      { kind: 'SUBSECTION', title: 'Реалізація серверної частини', weight: 10 },
      { kind: 'SUBSECTION', title: 'Тестування', weight: 8 },
    ],
  },
  { kind: 'CONCLUSION', title: 'Висновки', weight: 8 },
  { kind: 'SOURCES', title: 'Список використаних джерел', weight: 6 },
  { kind: 'APPENDIX', title: 'Додатки', weight: 4 },
]
