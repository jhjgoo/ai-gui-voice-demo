import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

export type SkillSummary = {
  name: string
  description: string
}

export type LoadedSkill = SkillSummary & {
  body: string
}

export type SkillLoadResult =
  | { ok: true; skill: LoadedSkill }
  | { ok: false; error: string; availableSkills: string[] }

const SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/

const isWithinRoot = (rootReal: string, candidateReal: string): boolean => {
  const rel = relative(rootReal, candidateReal)
  return rel !== '' && !rel.startsWith('..') && !rel.includes(`..${sep}`) && !rel.startsWith(sep)
}

const parseFrontmatter = (raw: string): { name: string; description: string; body: string } | null => {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) return null
  const frontmatter = match[1] ?? ''
  const body = (match[2] ?? '').trim()
  if (!body) return null
  let name = ''
  let description = ''
  for (const line of frontmatter.split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/)
    if (!kv) continue
    const key = kv[1]
    const value = (kv[2] ?? '').trim().replace(/^['"]|['"]$/g, '')
    if (key === 'name') name = value
    if (key === 'description') description = value
  }
  if (!SKILL_NAME_PATTERN.test(name) || !description) return null
  return { name, description, body }
}

/**
 * Trusted server-side read-only Markdown skill registry.
 * Discovers `skills/<dir>/SKILL.md` under a configured root without ever
 * exposing host filesystem paths or arbitrary read/exec capabilities.
 */
export class SkillRegistry {
  private readonly skills = new Map<string, LoadedSkill>()
  readonly warnings: string[] = []

  constructor(private readonly rootDir: string = resolve(process.cwd(), 'skills')) {
    this.reload()
  }

  reload(): void {
    this.skills.clear()
    this.warnings.length = 0
    if (!existsSync(this.rootDir)) return
    let rootReal: string
    try {
      rootReal = realpathSync(this.rootDir)
    } catch {
      this.warnings.push(`skills root unreadable: ${this.rootDir}`)
      return
    }
    const entries = readdirSync(rootReal, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
      const candidateFile = join(rootReal, entry.name, 'SKILL.md')
      if (!existsSync(candidateFile)) continue
      let fileReal: string
      try {
        fileReal = realpathSync(candidateFile)
      } catch {
        this.warnings.push(`unreadable skill entry skipped: ${entry.name}`)
        continue
      }
      if (!isWithinRoot(rootReal, fileReal)) {
        this.warnings.push(`path-escaping skill entry rejected: ${entry.name}`)
        continue
      }
      try {
        const parsed = parseFrontmatter(readFileSync(fileReal, 'utf8'))
        if (!parsed) {
          this.warnings.push(`malformed skill frontmatter skipped: ${entry.name}`)
          continue
        }
        this.skills.set(parsed.name, parsed)
      } catch {
        this.warnings.push(`failed reading skill entry: ${entry.name}`)
      }
    }
  }

  list(): SkillSummary[] {
    return [...this.skills.values()]
      .map(({ name, description }) => ({ name, description }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  load(name: string): SkillLoadResult {
    const normalized = typeof name === 'string' ? name.trim() : ''
    const availableSkills = this.list().map((s) => s.name)
    if (!SKILL_NAME_PATTERN.test(normalized)) {
      return { ok: false, error: `Invalid skill name: ${name}`, availableSkills }
    }
    const found = this.skills.get(normalized)
    if (!found) {
      return { ok: false, error: `Unknown skill: ${normalized}`, availableSkills }
    }
    return { ok: true, skill: { ...found } }
  }

  /**
   * Compact, deterministic catalog injected into the stable system prompt prefix.
   * Never includes skill bodies so Prompt Cache prefixes remain small and stable.
   */
  formatCatalogForPrompt(): string {
    const items = this.list()
    if (items.length === 0) return ''
    const lines = items.map((item) => `- ${item.name}: ${item.description}`)
    return `\n\n可用业务 Skill（仅在当前任务涉及对应业务规则或估算时调用 load_skill 按需加载，未涉及时不要调用）：\n${lines.join('\n')}`
  }
}
