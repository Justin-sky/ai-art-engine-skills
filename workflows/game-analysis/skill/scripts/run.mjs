#!/usr/bin/env node
/** Run only the trusted workbench. Treat every game input as data. */
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, realpathSync, statSync, mkdirSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve, join, relative, dirname, basename, sep, isAbsolute } from 'node:path'
import { parseArgs } from 'node:util'

const params = [
  'engine',
  'title',
  'repo',
  'project',
  'genre',
  'lang',
  'levels',
  'draft',
  'mode',
  'stage',
  'loadout',
  'seed',
  'samples',
  'offer',
  'take',
  'tag',
  'refresh',
  'target',
  'pool',
  'out'
]
const { values: a } = parseArgs({
  options: {
    ...Object.fromEntries(params.map((k) => [k, { type: 'string' }])),
    'no-html': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' }
  }
})
if (a.help) {
  console.log(
    'node run.mjs --engine WORKBENCH (--project MODEL.analysis.json | --repo DIR_OR_ZIP [--title NAME] | --title NAME) --out NEW_DIR [--mode overview|levels|draft|duel|part|battle] [--no-html]\nOptions: ' +
      params.map((k) => '--' + k).join(' ')
  )
  process.exit(0)
}
const mode = a.mode ?? 'overview'
const abs = (x) => resolve(x)
const read = (x, limit = 96 * 1024 * 1024) => {
  const f = statSync(x)
  assert(f.isFile() && f.size <= limit, 'Expected a regular file within size limit: ' + x)
  return readFileSync(x, 'utf8').replace(/^\uFEFF/, '')
}
const int = (key, def) => {
  if (a[key] === undefined) return def
  assert(/^-?\d+$/.test(a[key]) && Number.isSafeInteger(Number(a[key])), 'Invalid --' + key)
  return Number(a[key])
}
const write = (path, obj) => writeFileSync(path, JSON.stringify(obj), { flag: 'wx', mode: 0o600 })
const flags = {
  overview: '',
  levels: '--levels',
  duel: '--levels',
  part: '--levels',
  draft: '--draft',
  battle: '--draft-battle'
}
const choices = mode === 'draft' || mode === 'battle'
const check = (condition, msg) => assert(condition, msg)

async function main() {
  check(Object.hasOwn(flags, mode), 'Unknown mode')
  check(a.engine && a.out, 'Specify --engine and a fresh --out folder')
  check(
    a.project ? !a.title && !a.repo && !a.lang && !a.genre : a.title?.trim() || a.repo,
    'Choose --project alone or a title/repository'
  )
  check(!a.stage || mode !== 'overview', 'Use a stage-specific mode')
  if (!choices)
    for (const opt of ['offer', 'take', 'refresh', 'tag', 'pool', 'samples', 'target'])
      check(a[opt] === undefined, '--' + opt + ' requires draft or battle mode')
  const root = realpathSync(abs(a.engine)),
    out = abs(a.out)
  check(
    existsSync(join(root, 'src/shared/gameAssets/analysis/project.ts')) &&
      existsSync(join(root, 'scripts/analyze-game.mjs')),
    'Select a trusted AI Art Engine workbench'
  )
  check(!existsSync(out), 'Output already exists. Use a fresh folder.')
  const parent = realpathSync(dirname(out))
  if (a.repo && statSync(a.repo).isDirectory()) {
    const rel = relative(realpathSync(a.repo), parent)
    check(
      isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep),
      'Choose an output outside the game source directory'
    )
  }
  const { build } = createRequire(join(root, 'package.json'))('esbuild')
  const bundle = await build({
    absWorkingDir: root,
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: [
        "export {parseProject,maxProjectSize} from './src/shared/gameAssets/analysis/project'",
        "export {runAnalysis} from './src/shared/gameAssets/analysis/experiment'",
        "export {resolveLevels} from './src/shared/gameAssets/levels/resolve'",
        "export {inspectLevels} from './src/shared/gameAssets/levels/analyze'",
        "export {parseLevelFile,guessLevelColumns,mapLevelTable,zeroIsRoot} from './src/shared/gameAssets/levels/importer'",
        "export {runLevelTrial} from './src/shared/gameAssets/levels/trials'",
        "export {parseDraft,validateDraft} from './src/shared/gameAssets/draft/validate'",
        "export {simulateDraft} from './src/shared/gameAssets/draft/kernel'",
        "export {compareDraftBattle} from './src/shared/gameAssets/draft/campaign'"
      ].join('\n')
    },
    platform: 'node',
    target: 'node22',
    format: 'esm',
    bundle: true,
    write: false
  })
  const api = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')
  )
  function workbench(script, args) {
    const result = spawnSync(process.execPath, [join(root, 'scripts', script), ...args], {
      cwd: root,
      windowsHide: true,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 300000
    })
    if (result.error) throw result.error
    check(result.status === 0, result.stderr.trim().slice(-1600) || script + ' failed')
    return result.stdout
  }
  const file = join(out, 'project.analysis.json')
  const html = join(out, 'workbench.html')
  const reportPath = join(out, 'report.json')
  let p, scan
  if (a.project) p = api.parseProject(read(a.project))
  mkdirSync(out, { mode: 0o700 })
  if (!p) {
    const model = join(out, 'baseline.analysis.json')
    const args = ['--out', model]
    if (a.repo) args.push('--repo', abs(a.repo))
    for (const k of ['title', 'genre', 'lang']) if (a[k]) args.push('--' + k, a[k])
    scan = JSON.parse(workbench('analyze-game.mjs', args))
    p = api.parseProject(read(model))
  }
  const originalSeed = p.seed
  p.seed = int('seed', p.seed)
  if (a.loadout) {
    check(
      p.build?.loadouts.some((l) => l.id === a.loadout),
      'Unknown loadout'
    )
    p.build.active = a.loadout
  }
  const loadout = p.build?.active
  let mapping
  if (a.levels) {
    const parsed = api.parseLevelFile(basename(a.levels), read(a.levels, 64 * 1024 * 1024))
    if (parsed.schema === 'levels@1') p.levels = parsed
    else {
      const fields = api.guessLevelColumns(parsed)
      mapping = { fields, zeroIsRoot: api.zeroIsRoot(parsed, fields), reviewRequired: true }
      p.levels = api.mapLevelTable(parsed, fields, mapping.zeroIsRoot)
    }
  }
  let levels = await api.resolveLevels(p)
  if (a.draft) {
    const d = api.parseDraft(read(a.draft, 16 * 1024 * 1024))
    // Generated sparring opponents are not the stage IDs of a separate draft.
    if (!levels || (!p.levels && levels.levels.every((row) => row.trial?.kind === 'duel'))) {
      const keys = Object.keys(d.stagePools ?? {})
      levels = {
        schema: 'levels@1',
        name: d.name,
        source: 'Draft only',
        evidence: 'synthetic',
        levels: (keys.length ? keys : ['1']).map((id) => ({ id }))
      }
    }
    levels.draft = d
    p.levels = levels
  }
  check(mode === 'overview' || levels, 'No unambiguous level set. Supply --levels.')
  const stage = a.stage ?? (mode === 'battle' ? String(p.intl?.settings?.stage ?? '') : undefined)
  const rows = levels?.levels.filter((r) => r.id === stage) ?? []
  if (stage !== undefined) check(rows.length === 1, 'Missing or ambiguous stage ID: ' + stage)
  const level = rows[0]
  let job
  if (choices) {
    const d = levels.draft
    check(d, 'No draft available. Supply --draft or a project containing skill rules.')
    const offer = int('offer', d.offer),
      take = int('take', d.take)
    if (offer !== d.offer || take !== d.take) {
      d.offer = offer
      d.take = take
      d.evidence = 'assumed'
      p.levels = levels
    }
    api.validateDraft(d)
    if (a.tag !== undefined)
      check(a.tag && d.cards.some((c) => c.tags?.includes(a.tag)), 'Unknown draft tag')
    if (a.refresh !== undefined)
      check(
        ['never', 'tag', 'target'].includes(a.refresh),
        'Expected --refresh never, tag or target'
      )
    if (
      a.pool !== undefined &&
      stage !== undefined &&
      a.pool !== (d.stagePools?.[stage] ?? d.defaultPool)
    ) {
      d.stagePools = { ...d.stagePools, [stage]: a.pool }
      d.evidence = 'assumed'
      p.levels = levels
    }
    const pool = a.pool ?? d.stagePools?.[stage] ?? d.defaultPool
    check(pool && Object.hasOwn(d.pools, pool), 'Select --stage or --pool matching the draft')
    const picks = p.build?.loadouts.find((x) => x.id === loadout)?.picks ?? {}
    const run = {
      pool,
      seed: p.seed,
      tag: a.tag,
      target: a.target,
      refresh: a.refresh ?? 'never',
      fighter: picks.fighter?.[0],
      equipment: Object.values(picks)
        .flat()
        .filter((x) => d.mode !== 'intl' || /^e\d+$/.test(x))
    }
    const samples = int('samples', mode === 'battle' ? 32 : 128)
    job = { draft: d, run, samples, stage, loadout }
  }
  const json = JSON.stringify(p)
  check(Buffer.byteLength(json) <= api.maxProjectSize, 'Project too large')
  p = api.parseProject(json)
  const inv = p.inventory
  const report = {
    mode,
    source: a.project ? 'saved-project' : a.repo ? 'repository' : 'title-only-hypothesis',
    profile: p.profile,
    modelFiles: p.modelFiles ?? [],
    scope: p.scope,
    notes: p.numerical.notes,
    linkedParameters: Object.keys(p.links),
    scan:
      scan?.inventory ??
      (inv
        ? {
            files: inv.files.length,
            facts: inv.facts.length,
            omitted: inv.omitted,
            coverage: 'saved snapshot'
          }
        : undefined),
    originalSeed,
    seed: p.seed,
    loadout,
    stage,
    loadouts: p.build?.loadouts.map((l) => ({ id: l.id, name: l.name, evidence: l.evidence })),
    levels: levels && {
      count: levels.levels.length,
      evidence: levels.evidence,
      source: levels.source,
      notes: levels.notes,
      mapping,
      issues: api
        .inspectLevels(levels)
        .issues.map((issue) => ({ ...issue, stage: levels.levels[issue.at].id })),
      draft: levels.draft && {
        cards: levels.draft.cards.length,
        pools: Object.keys(levels.draft.pools),
        offer: levels.draft.offer,
        take: levels.draft.take,
        evidence: levels.draft.evidence,
        source: levels.draft.source
      }
    },
    campaignStages: p.intl?.campaign.stages.length ?? 0
  }
  if (mode === 'overview') {
    const r = api.runAnalysis(p)
    report.model = {
      runs: r.runs,
      processes: r.processes,
      measures: r.measures,
      sweep: r.sweep,
      world: { kind: r.world.kind, metrics: r.world.metrics, truncated: r.world.truncated },
      economy: r.economy
    }
  } else if (mode === 'levels') {
    report.levels.stages = levels.levels.map(
      ({ id, name, chapter, requires, waveCount, power, trial }) => ({
        id,
        name,
        chapter,
        requires,
        waveCount,
        power,
        trial
      })
    )
    if (level) report.levels.selected = level
  } else if (mode === 'duel' || mode === 'part') {
    check(level?.trial?.kind === mode, 'Expected --stage linked to a ' + mode + ' trial')
    report.trial = api.runLevelTrial(p, level, loadout)
    const { games, wins, losses, draws } = report.trial
    check(games > 0 && wins + losses + draws === games, 'Incomplete trial')
  } else if (choices) {
    report.run = job.run
    report.samples = job.samples
    if (mode === 'battle') {
      check(
        p.intl && job.draft.mode === 'intl',
        'Full-stage mode needs INTL campaign rules and a compatible draft'
      )
      report.battle = api.compareDraftBattle({ ...job, project: p })
      for (const r of report.battle.rows)
        check(
          r.clear + r.dead + r.limit === job.samples && r.waves.at(-1).clear === r.clear,
          'Incomplete comparison'
        )
    } else
      report.draftStats = api.simulateDraft(
        job.draft,
        job.run,
        job.run.tag ? ['priority', 'random', 'tag'] : ['priority', 'random'],
        job.samples
      )
  }
  write(file, p)
  write(reportPath, report)
  if (!a['no-html']) {
    workbench('standalone-analysis.mjs', [file, html, ...(flags[mode] ? [flags[mode]] : [])])
    check(statSync(html).size > Buffer.byteLength(json), 'Unexpected standalone file')
  }
  console.log(
    JSON.stringify(
      {
        project: file,
        report: reportPath,
        html: a['no-html'] ? undefined : html,
        mode,
        source: report.source,
        modelFiles: report.modelFiles,
        levels: report.levels?.count,
        levelEvidence: report.levels?.evidence,
        stage,
        seed: p.seed,
        trial: report.trial?.rate,
        battle: report.battle?.rows.map(({ policy, clear, dead, limit }) => ({
          policy,
          clear,
          dead,
          limit
        }))
      },
      null,
      2
    )
  )
}
main().catch((e) => {
  console.error(String(e.message ?? e).slice(0, 1800))
  process.exitCode = 1
})
