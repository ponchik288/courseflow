import { useCallback, useEffect, useRef, useState } from 'react'

export type SaveStatus = 'saved' | 'pending' | 'error'

/**
 * Автозбереження з відкладенням: зміни надсилаються через `delay` мс після останнього
 * натискання клавіші. Запити йдуть строго по одному: якщо під час збереження зʼявилися
 * нові зміни, вони надсилаються одразу після нього, тому старий текст не може
 * перезаписати новіший. Незбережене надсилається і під час виходу з розділу.
 */
export function useAutosave<T>(save: (value: T) => Promise<void>, delay = 1000) {
  const [status, setStatus] = useState<SaveStatus>('saved')
  const pending = useRef<{ value: T } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saving = useRef(false)
  const saveRef = useRef(save)

  useEffect(() => {
    saveRef.current = save
  })

  const flush = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
    if (saving.current) return
    saving.current = true
    // Поки є незбережене, надсилаємо по одному запиту: зміни, що зʼявилися під час
    // попереднього збереження, підуть наступним колом циклу.
    while (pending.current) {
      const current = pending.current
      pending.current = null
      try {
        await saveRef.current(current.value)
      } catch {
        // Невдала спроба не має губити текст: лишаємо його в черзі, якщо новішого ще немає.
        pending.current ??= current
        saving.current = false
        setStatus('error')
        return
      }
    }
    saving.current = false
    setStatus('saved')
  }, [])

  const schedule = useCallback(
    (value: T) => {
      pending.current = { value }
      setStatus('pending')
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => void flush(), delay)
    },
    [flush, delay],
  )

  // Перехід до іншого розділу або сторінки: зберігаємо одразу, не чекаючи таймера.
  useEffect(
    () => () => {
      void flush()
    },
    [flush],
  )

  // Закриття вкладки з незбереженими змінами: браузер перепитає користувача.
  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (pending.current || saving.current) event.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  return { status, schedule, flush }
}
