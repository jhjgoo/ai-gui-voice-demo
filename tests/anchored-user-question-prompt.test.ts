import { describe, expect, it } from 'vitest'
import { organizeQuestionOptions } from '../src/web/sdk-runtime/AnchoredUserQuestionPrompt.js'
import type { UserQuestionRequest } from '../src/web/sdk-runtime/AnchoredUserQuestionPrompt.js'

const question = (options: UserQuestionRequest['options']): Pick<UserQuestionRequest, 'options' | 'allowFreeText' | 'purpose'> => ({
  options,
  allowFreeText: true,
  purpose: 'input',
})

describe('organizeQuestionOptions', () => {
  it('puts the recommendation first and collapses multiple secondary options', () => {
    const view = organizeQuestionOptions(question([
      { id: 'beijing', label: '北京客户交流' },
      { id: 'shanghai', label: '上海客户交流', description: '与最近 3 笔费用一致', recommended: true },
      { id: 'east', label: '华东区域市场活动' },
      { id: 'rd', label: '研发协作项目' },
    ]).options)

    expect(view.primary).toMatchObject({ id: 'shanghai', recommended: true })
    expect(view.secondary).toHaveLength(3)
    expect(view.collapsed).toBe(true)
    expect(view.toggleLabel).toBe('查看其他 3 个选项')
  })

  it('shows both authorization choices directly', () => {
    const view = organizeQuestionOptions([
      { id: 'cancel', label: '暂不提交', description: '保留当前内容，AI 不执行该动作', recommended: true },
      { id: 'authorize', label: '确认提交', description: 'AI 将点击该按钮一次' },
    ])

    expect(view.primary.id).toBe('cancel')
    expect(view.secondary).toHaveLength(1)
    expect(view.collapsed).toBe(false)
    expect(view.toggleLabel).toBeUndefined()
  })

  it('shows up to three options directly without collapsing', () => {
    const view = organizeQuestionOptions([
      { id: 'a', label: 'A 项目', recommended: true },
      { id: 'b', label: 'B 项目' },
      { id: 'c', label: 'C 项目' },
    ])

    expect(view.collapsed).toBe(false)
    expect(view.toggleLabel).toBeUndefined()
    expect(view.secondary).toHaveLength(2)
    expect(JSON.stringify(view)).not.toMatch(/按 A|推荐不是默认|低风险/)
  })
})
