import { createRoot } from 'react-dom/client'
import { ExpenseForm } from './host-form/ExpenseForm'
import { readFixtureOptions } from './fixture-options.js'

const { fixture, adapter } = readFixtureOptions(window.location.search)

createRoot(document.getElementById('root')!).render(<ExpenseForm fixture={fixture} adapter={adapter} />)
