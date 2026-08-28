import type { PageActionResult, PageObservation, RuntimePageAction } from '../shared/page-protocol.js'
import { compileDemoTask } from './demo-task-compiler.js'
import { executePageIntent } from './page-intent.js'
import type { FormSession } from './maycur-form-session.js'

type ScriptPort = {
  observe(): Promise<PageObservation>
  execute(action: RuntimePageAction): Promise<PageActionResult>
  activity(message: string): void
  waitForUser(message: string): void
}

export const createMaycurExpenseScript = (session: FormSession) => async (port: ScriptPort) => {
  const details = session.subforms.find(({ subformCode }) => subformCode === 'expense_details')?.rows ?? []
  port.activity(`已理解任务\n将填写 ${session.fields.length} 个主表字段、${details.length} 条费用明细`)
  let intents
  try {
    intents = compileDemoTask(session)
  } catch (error) {
    port.waitForUser(error instanceof Error ? error.message : '任务数据不完整')
    return
  }
  port.activity('已观察页面\n已定位主表字段和费用明细入口')
  let currentDetail = 0
  let observation: PageObservation | undefined
  for (const intent of intents) {
    if (intent.kind === 'activate' && intent.label === '添加费用明细') {
      currentDetail += 1
      port.activity(`正在操作：费用明细 ${currentDetail}/${details.length}\n打开明细弹框`)
    }
    try {
      const execution = await executePageIntent(intent, port, observation)
      observation = execution.observation
      if (!execution.completed) return
    } catch (firstError) {
      try {
        const execution = await executePageIntent(intent, port)
        observation = execution.observation
        if (!execution.completed) return
      } catch (secondError) {
        const message = secondError instanceof Error ? secondError.message : firstError instanceof Error ? firstError.message : '页面操作失败'
        port.waitForUser(`页面未能完成“${intent.label}”：${message}`)
        return
      }
    }
  }
  port.activity(`已完成填写\n主表字段已完成；费用明细 ${details.length}/${details.length} 已保存；页面未自动提交`)
}
