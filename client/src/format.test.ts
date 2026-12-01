import { describe, expect, it } from 'vitest'
import type { OutlineNode } from './api'
import { decimal, formatDateTime, shortDate, todayIso } from './format'
import { formatVolume, nodeChars, nodeWeight } from './sections'

const node = (over: Partial<OutlineNode>): OutlineNode => ({
  id: 'x',
  parentId: null,
  kind: 'SUBSECTION',
  title: 'x',
  number: null,
  weight: 0,
  completed: false,
  progress: 0,
  charCount: 0,
  targetChars: 0,
  children: [],
  ...over,
})

describe('дати й числа', () => {
  it('показує коротку дату за UTC', () => {
    expect(shortDate('2026-12-14')).toBe('14 груд.')
    expect(shortDate('2026-12-14T00:00:00.000Z')).toBe('14 груд.')
  })

  it('повертає сьогоднішній день за місцевим часом', () => {
    expect(todayIso(new Date(2026, 11, 1, 23, 59))).toBe('2026-12-01')
    expect(todayIso(new Date(2027, 0, 5, 0, 1))).toBe('2027-01-05')
  })

  it('показує дату й час події за місцевим часом', () => {
    expect(formatDateTime(new Date(2026, 11, 2, 0, 50).toISOString())).toBe('2 грудня, 00:50')
  })

  it('пише дробові числа з комою', () => {
    expect(decimal(2.5)).toBe('2,5')
    expect(decimal(3)).toBe('3,0')
    expect(decimal(37.6, 0)).toBe('38')
  })
})

describe('обсяг і ваги розділів', () => {
  it('показує написане проти очікуваного в сторінках', () => {
    expect(formatVolume(720, 4860)).toBe('0,4 з 2,7 стор.')
    expect(formatVolume(0, 1800)).toBe('0,0 з 1,0 стор.')
    expect(formatVolume(500, 0)).toBe('')
  })

  it('підсумовує обсяг і ваги розділу з підрозділами', () => {
    const chapter = node({
      charCount: 200,
      weight: 10,
      children: [node({ charCount: 1000, weight: 5 }), node({ charCount: 300, weight: 8 })],
    })
    expect(nodeChars(chapter)).toBe(1500)
    // Власна вага розділу з підрозділами у формулі не бере участі.
    expect(nodeWeight(chapter)).toBe(13)
    expect(nodeWeight(node({ weight: 9 }))).toBe(9)
  })
})
