import { describe, expect, it } from 'vitest'
import { countWords, slideTemplate, speechSeconds, TYPICAL_QUESTIONS } from './defense'

describe('тривалість доповіді', () => {
  it('рахує слова й не зважає на окремі розділові знаки', () => {
    expect(countWords('Добрий день, шановна комісіє!')).toBe(4)
    expect(countWords('  React  –  це   бібліотека  ')).toBe(3)
    expect(countWords('— … !')).toBe(0)
    expect(countWords('')).toBe(0)
  })

  it('оцінює час читання за темпом 120 слів на хвилину', () => {
    expect(speechSeconds('слово '.repeat(120))).toBe(60)
    expect(speechSeconds('слово '.repeat(30))).toBe(15)
    expect(speechSeconds('')).toBe(0)
  })
})

describe('slideTemplate', () => {
  const project = {
    topic: 'Розробка програми для підтримки написання курсової',
    student: 'Шевченко Т. Г.',
    studentGroup: 'ФЕІ-35',
    supervisor: 'Франко І. Я.',
    supervisorTitle: 'доц.',
  }

  it('складає план із 12 слайдів від проблеми до висновків', () => {
    const slides = slideTemplate(project)
    expect(slides).toHaveLength(12)
    expect(slides.map((slide) => slide.title)).toEqual(
      expect.arrayContaining(['Актуальність і проблема', 'Мета й завдання', 'Архітектура', 'Тестування', 'Висновки']),
    )
    expect(slides.every((slide) => slide.content.length > 0)).toBe(true)
  })

  it('заповнює титульний слайд даними роботи', () => {
    expect(slideTemplate(project)[0]).toEqual({
      title: 'Титульний слайд',
      content: 'Розробка програми для підтримки написання курсової\nШевченко Т. Г., група ФЕІ-35\nНауковий керівник: доц. Франко І. Я.',
    })
  })

  it('пропускає рядки, для яких немає даних', () => {
    const empty = { ...project, student: '', studentGroup: '', supervisor: '', supervisorTitle: '' }
    expect(slideTemplate(empty)[0].content).toBe(project.topic)
  })
})

describe('TYPICAL_QUESTIONS', () => {
  it('містить десять різних запитань', () => {
    expect(TYPICAL_QUESTIONS).toHaveLength(10)
    expect(new Set(TYPICAL_QUESTIONS).size).toBe(10)
    expect(TYPICAL_QUESTIONS.every((question) => question.endsWith('?'))).toBe(true)
  })
})
