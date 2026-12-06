import { useCallback, useEffect, useState } from 'react'

// Dark mode: сонголтыг localStorage-д хадгалж, <html data-theme="dark|light"> болгоно.
// Анхны утгыг index.html дахь скрипт тавьсан байдаг.
const current = () =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'

export default function useTheme() {
  const [theme, setTheme] = useState(current)
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('theme', theme)
    } catch {
      /* private mode */
    }
  }, [theme])
  const toggle = useCallback(
    () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')),
    [],
  )
  return { theme, toggle }
}
