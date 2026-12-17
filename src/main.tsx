import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { loadBackend } from './backend'
import { App } from './ui/App'
import './ui/styles.css'

const container = document.getElementById('root')
if (!container) throw new Error('#root がありません')

loadBackend().then((backend) => {
  createRoot(container).render(
    <StrictMode>
      <App backend={backend} />
    </StrictMode>,
  )
})
