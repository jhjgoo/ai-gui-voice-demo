import { createRoot } from 'react-dom/client'
import { ExpenseForm } from './host-form/ExpenseForm'
import { readFixtureOptions } from './fixture-options.js'
import demoFormSession from '../../fixtures/form-session.json'

const demoTaskInput = '填写上海客户交流差旅报销：法人每刻科技，华东销售部，项目客户 A；两条费用明细为高铁票和客户工作餐。'

document.title = '书签 Runtime 验收'

const { fixture, adapter, logLevel } = readFixtureOptions(location.search)
const defaultFormSession = fixture === 'adversarial'
  ? {
      ...demoFormSession,
      travel: {
        itineraries: [{ departure: '上海', destination: '杭州', startsOn: '2026-08-12' }],
        paymentAccount: '招商银行（1234）',
        linkedRequest: '差旅申请：上海客户交流',
        loanOffset: 200,
      },
    }
  : demoFormSession

let runtimeHandle: { destroy(): void } | undefined

const gatewayUrl = () => {
  const base = import.meta.env.VITE_AGENT_CORE_URL ?? `${location.protocol}//${location.hostname}:8000`
  return `${base.replace(/^http/, 'ws')}/runtime`
}

const loadRuntime = () => new Promise<void>((resolve, reject) => {
  const script = document.createElement('script')
  script.src = import.meta.env.DEV ? '/dist/ai-page-runtime.iife.js' : '/ai-page-runtime.iife.js'
  script.onload = () => resolve()
  script.onerror = () => reject(new Error('AI Runtime 加载失败'))
  document.head.append(script)
})

void loadRuntime()
  .then(() => {
    const runtime = window.MaycurAiPageRuntime
    if (!runtime) throw new Error('AI Runtime 加载失败')
    runtimeHandle = runtime.init({
      gatewayUrl: gatewayUrl(),
      defaults: { formSession: JSON.stringify(defaultFormSession, null, 2), taskInput: demoTaskInput },
      ...(logLevel ? { logLevel } : {}),
      ...(adapter === 'demo' ? {
        platformAdapter: {
          load: () => import('./demo-adapter/DemoPageAdapter.js').then(({ loadDemoPageAdapter }) => loadDemoPageAdapter(document)),
        },
      } : {}),
    })
  })
  .catch((error: unknown) => {
    const alert = document.createElement('p')
    alert.setAttribute('role', 'alert')
    alert.textContent = error instanceof Error ? error.message : 'AI Runtime 加载失败'
    document.getElementById('root')?.append(alert)
  })

window.addEventListener('pagehide', () => runtimeHandle?.destroy())

createRoot(document.getElementById('root')!).render(<ExpenseForm fixture={fixture} adapter={adapter} />)
