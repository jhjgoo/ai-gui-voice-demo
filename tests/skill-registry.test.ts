import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SkillRegistry } from '../src/server/skill-registry.js'

describe('SkillRegistry', () => {
  it('discovers valid skills, formats a compact catalog without bodies, and loads on demand', () => {
    const dir = mkdtempSync(join(tmpdir(), 'maycur-skills-'))
    try {
      mkdirSync(join(dir, 'alpha'))
      writeFileSync(join(dir, 'alpha', 'SKILL.md'), '---\nname: alpha-rule\ndescription: Alpha summary\n---\n# Body\nSecret body detail\n')
      mkdirSync(join(dir, 'broken'))
      writeFileSync(join(dir, 'broken', 'SKILL.md'), 'no frontmatter here')

      const registry = new SkillRegistry(dir)
      expect(registry.list()).toEqual([{ name: 'alpha-rule', description: 'Alpha summary' }])
      expect(registry.warnings.some((w) => w.includes('broken'))).toBe(true)

      const catalog = registry.formatCatalogForPrompt()
      expect(catalog).toContain('alpha-rule: Alpha summary')
      expect(catalog).not.toContain('Secret body detail')

      const loaded = registry.load('alpha-rule')
      expect(loaded.ok).toBe(true)
      if (loaded.ok) expect(loaded.skill.body).toContain('Secret body detail')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('rejects symlink escapes and path traversal names', () => {
    const dir = mkdtempSync(join(tmpdir(), 'maycur-skills-sec-'))
    const outside = mkdtempSync(join(tmpdir(), 'maycur-skills-outside-'))
    try {
      writeFileSync(join(outside, 'SKILL.md'), '---\nname: escaped\ndescription: Escaped\n---\nBad\n')
      symlinkSync(outside, join(dir, 'escape-link'))

      const registry = new SkillRegistry(dir)
      expect(registry.list()).toEqual([])
      expect(registry.warnings.some((w) => w.includes('rejected'))).toBe(true)

      const bad = registry.load('../outside')
      expect(bad).toEqual({ ok: false, error: 'Invalid skill name: ../outside', availableSkills: [] })

      const missing = registry.load('non-existent')
      expect(missing).toEqual({ ok: false, error: 'Unknown skill: non-existent', availableSkills: [] })
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('loads the built-in travel-expense-estimation skill cleanly', () => {
    const registry = new SkillRegistry(resolve(process.cwd(), 'skills'))
    expect(registry.list().some((s) => s.name === 'travel-expense-estimation')).toBe(true)
    const loaded = registry.load('travel-expense-estimation')
    expect(loaded.ok).toBe(true)
    if (loaded.ok) {
      expect(loaded.skill.body).toContain('ask_user')
      expect(loaded.skill.body).toContain('recommended=true')
    }
  })
})
