import type { SectionKind } from '@prisma/client'

export interface TemplateNode {
  kind: SectionKind
  title: string
  /** Вага у формулі прогресу. Розділ із підрозділами ваги не має: рахуються підрозділи. */
  weight: number
  children?: TemplateNode[]
}

/**
 * Обов'язкова структура курсової роботи за документом
 * «Вимоги до курсової роботи (Оновлена версія)» ФЕКТ ЛНУ імені Івана Франка.
 * Порядок частин відповідає вимогам; ваги в сумі дають 100.
 * Зміст формується автоматично під час експорту, тому його вага дорівнює нулю.
 */
export const COURSEWORK_TEMPLATE: TemplateNode[] = [
  { kind: 'TITLE_PAGE', title: 'Титульна сторінка', weight: 2 },
  { kind: 'ABSTRACT', title: 'Анотація', weight: 4 },
  { kind: 'GLOSSARY', title: 'Перелік умовних позначень, скорочень та термінів', weight: 2 },
  { kind: 'CONTENTS', title: 'Зміст', weight: 0 },
  { kind: 'INTRO', title: 'Вступ', weight: 9 },
  {
    kind: 'CHAPTER',
    title: 'Постановка завдання',
    weight: 0,
    children: [
      { kind: 'SUBSECTION', title: 'Вхідні дані для виконання проєкту', weight: 5 },
      { kind: 'SUBSECTION', title: 'Очікувані результати та аналіз аналогічних рішень', weight: 8 },
    ],
  },
  {
    kind: 'CHAPTER',
    title: 'Теоретичні відомості',
    weight: 0,
    children: [
      { kind: 'SUBSECTION', title: 'Опис предметної області', weight: 7 },
      { kind: 'SUBSECTION', title: 'Опис технологій та інструментів', weight: 8 },
    ],
  },
  {
    kind: 'CHAPTER',
    title: 'Реалізація проєкту',
    weight: 0,
    children: [
      { kind: 'SUBSECTION', title: 'Архітектура та вибір технологій', weight: 10 },
      { kind: 'SUBSECTION', title: 'Опис процесу розробки', weight: 12 },
    ],
  },
  {
    kind: 'CHAPTER',
    title: 'Тестування',
    weight: 0,
    children: [
      { kind: 'SUBSECTION', title: 'Методика тестування результатів', weight: 4 },
      { kind: 'SUBSECTION', title: 'Результати тестування', weight: 5 },
      { kind: 'SUBSECTION', title: 'Відповідність проєкту поставленому завданню', weight: 3 },
      { kind: 'SUBSECTION', title: 'Демонстрація функціональних можливостей', weight: 5 },
    ],
  },
  { kind: 'CONCLUSION', title: 'Висновки', weight: 6 },
  { kind: 'REPO_LINK', title: 'Покликання на код проєкту на GitHub', weight: 1 },
  { kind: 'SOURCES', title: 'Список використаних джерел', weight: 5 },
  { kind: 'APPENDIX', title: 'Інструкція із запуску та опис файлів проєкту', weight: 4 },
]
