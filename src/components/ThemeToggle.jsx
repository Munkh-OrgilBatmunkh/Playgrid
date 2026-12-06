import useTheme from '../hooks/useTheme'

export default function ThemeToggle() {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  return (
    <button className="theme-toggle" onClick={toggle} aria-label={dark ? 'Гэрэлт горим' : 'Харанхуй горим'} title={dark ? 'Гэрэлт горим' : 'Харанхуй горим'}>
      {dark ? '☀' : '☾'}
    </button>
  )
}
