import { createRoot } from 'react-dom/client'
import { AgentPanel } from './agent-ui/AgentPanel'

const testBridge = new URLSearchParams(window.location.search).has('bridge-test')

createRoot(document.getElementById('root')!).render(<AgentPanel testBridge={testBridge} />)
