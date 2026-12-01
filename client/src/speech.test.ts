import { describe, expect, it } from 'vitest'
import { countWords, formatClock, formatDuration, speechSeconds } from './speech'

describe('тривалість доповіді', () => {
  it('рахує слова так само, як сервер', () => {
    expect(countWords('Добрий день, шановна комісіє!')).toBe(4)
    expect(countWords('— … !')).toBe(0)
    expect(countWords('')).toBe(0)
  })

  it('оцінює час читання за заданим темпом', () => {
    expect(speechSeconds('слово '.repeat(120), 120)).toBe(60)
    expect(speechSeconds('слово '.repeat(30), 120)).toBe(15)
    expect(speechSeconds('слово '.repeat(30), 90)).toBe(20)
  })

  it('показує тривалість словами', () => {
    expect(formatDuration(0)).toBe('0 с')
    expect(formatDuration(45)).toBe('45 с')
    expect(formatDuration(420)).toBe('7 хв')
    expect(formatDuration(380.4)).toBe('6 хв 20 с')
    expect(formatDuration(-5)).toBe('0 с')
  })

  it('показує час на таймері', () => {
    expect(formatClock(0)).toBe('00:00')
    expect(formatClock(65.9)).toBe('01:05')
    expect(formatClock(600)).toBe('10:00')
  })
})
