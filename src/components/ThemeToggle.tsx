import { useState } from 'react'
import { Icon } from './icons.tsx'
import ui from '../ui.module.css'

export function ThemeToggle() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme)
  const next = theme === 'light' ? 'dark' : 'light'
  return (
    <button
      type="button"
      className={ui.button}
      aria-label={`Switch to ${next} theme`}
      onClick={() => {
        document.documentElement.dataset.theme = next
        localStorage.setItem('coco-bongo:theme', next)
        setTheme(next)
      }}
    >
      <Icon name={next === 'light' ? 'sun' : 'moon'} />
    </button>
  )
}
