import { createRoot } from 'react-dom/client'
import { ExpenseForm } from './host-form/ExpenseForm'

function App() {
  return (
    <>
      <ExpenseForm />
      <iframe title="AI 协作" src="/agent.html" />
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
