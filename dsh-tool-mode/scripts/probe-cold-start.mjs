#!/usr/bin/env node
/**
 * R26 fresh-install cold-start structural probe.
 *
 * WHAT THIS MEASURES
 *   Against an EMPTY throw-away store (a temp dir with no authoring file), the probe composes
 *   the structural day-one digest exactly as the host does on the cold-start path:
 *
 *     catalogLine = buildOnDeviceCapabilityIndex({ registeredTools, catalogModels })   // R16
 *     digest      = buildColdStartDigest({ catalogLine, route? })                      // R26
 *
 *   and separately exercises the R23 tier-1 loader:
 *     - the COMMITTED mapping (status "proposed", version 0) must be REFUSED, so no hint appears;
 *     - a TEMP REVIEWED copy of the same rules must load and route, so the hint appears once.
 *
 * WHY FUNCTION-LEVEL (stated, not hidden)
 *   The host builds this text inside a closure that needs a live `Agent` (the digest section is
 *   assembled per request with a caller scope). A script has no agent, so mounting the host would
 *   measure an empty fail-open section rather than the structural layer. This probe therefore
 *   calls the SAME exported functions the closure calls, in the same order, with the same inputs.
 *   That is the strongest measurement available without an agent turn; it is NOT a claim that the
 *   prompt-embedded section was observed.
 *
 * WHAT IT NEVER DOES
 *   - No model call, no host mount, no install/publish, no restart. The store is a temp dir and is
 *     removed at the end.
 *   - It never invents a catalog line: the registered set is the standard-contract tool names the
 *     package itself declares, recorded in the artifact so the input is auditable.
 *   - It never reports PASS unless every acceptance clause below is measured true.
 *
 * ACCEPTANCE (PASS requires all six)
 *   1. exactly ONE directive ("Task shape:") in the reviewed-route digest
 *   2. the catalog line is present and non-empty
 *   3. "no usage yet" evidence wording is present
 *   4. no starter artifacts: no "Use " imperative, no "0 uses"/"0 failures", no agent_/workflow_ names
 *   5. the PROPOSED committed mapping yields NO hint (loader blocked; zero directives)
 *   6. a temp REVIEWED copy of the same rules yields exactly one hint naming the routed tool
 *
 * STATUS / EXIT CODES   0 PASS / 1 FAIL / 2 BLOCKED
 *
 * USAGE
 *   node scripts/probe-cold-start.mjs
 *   Sealed output: verification/results/decision-model/cold-start-probe.json
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/*
 * "Task shape" is the plan's R23 domain term, and these are the package's OWN exported
 * identifiers (loadTaskShapePatterns, routeTaskShape, DEFAULT_TASK_SHAPE_PATTERNS_PATH).
 * Renaming them in the probe would misdescribe the product surface it is measuring, so the
 * naming rule is disabled here for the same reason the package modules disable it.
 */
/* oxlint-disable anti-slop/no-shape-in-symbol-names */

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '..')
const PKG = join(REPO_ROOT, 'packages', 'dsh-tool-mode')
const SRC = join(PKG, 'src')
const OUT_FILE = join(REPO_ROOT, 'verification', 'results', 'decision-model', 'cold-start-probe.json')
const COMMITTED_PATTERNS = join(PKG, 'config', 'task-shape-patterns.json')

/**
 * The prompt used for the reviewed-route case.
 *
 * It matches the committed `language-counts` cue `\bhow many\b[^.\n]{0,20}\blanguages?\b` and
 * trips none of that rule's negatives. The probe does not edit the rule to fit a prompt: the
 * temp reviewed copy re-uses the committed cues verbatim, so this prompt must fit THEM.
 */
const ROUTE_PROMPT = 'How many languages are in each of these texts?'

/** Import a TypeScript module from the package source through Node's type stripping. */
async function importSrc(name) {
  return import(pathToFileURL(join(SRC, name)).href)
}

/** Count non-overlapping occurrences of a literal. */
function count(text, literal) {
  return text.split(literal).length - 1
}

async function main() {
  const recordedAt = new Date().toISOString()
  const blockedReasons = []
  const failures = []
  const checks = {}
  const observed = { digests: {}, loader: {}, routing: {}, catalog: {} }

  // ---- an empty throw-away store -------------------------------------------------------
  const store = mkdtempSync(join(tmpdir(), 'cold-start-probe-'))
  const storeEntries = (() => {
    try {
      return readFileSync(join(store, 'agent-authoring.json'))
    } catch {
      return undefined
    }
  })()
  observed.store = {
    path: store,
    empty: storeEntries === undefined,
    note: 'temp dir; no agent-authoring.json is created, so the caller has zero authored artifacts',
  }
  if (storeEntries !== undefined) failures.push('the throw-away store unexpectedly carried an authoring document')

  // ---- modules -------------------------------------------------------------------------
  let buildColdStartDigest, COLD_START_MAX_CHARS, COLD_START_MAX_LINES
  let buildOnDeviceCapabilityIndex
  let loadTaskShapePatterns, DEFAULT_TASK_SHAPE_PATTERNS_PATH
  let routeTaskShape, toolForTaskFamily
  let STANDARD_CONTRACTS
  try {
    ;({ buildColdStartDigest, COLD_START_MAX_CHARS, COLD_START_MAX_LINES } = await importSrc('cold-start-digest.ts'))
    ;({ buildOnDeviceCapabilityIndex } = await importSrc('on-device-surface.ts'))
    ;({
      loadTaskShapePatterns,
      DEFAULT_TASK_SHAPE_PATTERNS_PATH,
    } = await importSrc('task-shape-patterns.ts'))
    ;({ routeTaskShape, toolForTaskFamily } = await importSrc('task-router.ts'))
    ;({ STANDARD_CONTRACTS } = await import('@try-works/tool-mode-contracts'))
  } catch (error) {
    blockedReasons.push('the package modules could not be imported: ' + (error instanceof Error ? error.message : String(error)))
  }

  if (blockedReasons.length === 0) {
    try {
      if (!existsSync(COMMITTED_PATTERNS)) {
        blockedReasons.push('the committed task-shape mapping is missing at ' + COMMITTED_PATTERNS)
      } else {
        // ---- 1. the COMMITTED (PROPOSED) mapping must be refused ------------------------
        const committedRaw = JSON.parse(readFileSync(COMMITTED_PATTERNS, 'utf8'))
        observed.loader.committedFile = {
          path: COMMITTED_PATTERNS,
          version: committedRaw.version,
          status: committedRaw.status,
          reviewedAt: committedRaw.reviewedAt,
          ruleCount: Array.isArray(committedRaw.rules) ? committedRaw.rules.length : 0,
        }
        const committed = loadTaskShapePatterns(COMMITTED_PATTERNS)
        observed.loader.committedOutcome = committed
        const committedBlocked = committed.status === 'blocked'
        checks.proposedMappingRefused = committedBlocked
        checks.proposedRefusalNamesReview = committedBlocked && String(committed.code) === 'PATTERNS_NOT_REVIEWED'
        if (!committedBlocked) failures.push('the PROPOSED committed mapping was ACCEPTED; an unreviewed file must be refused')
        else if (!checks.proposedRefusalNamesReview) {
          failures.push('the committed mapping was refused for an unexpected reason: ' + String(committed.code))
        }
        // The default path (what the host uses when no patternFile is configured) must refuse too.
        const viaDefault = loadTaskShapePatterns()
        observed.loader.defaultPathOutcome = viaDefault
        checks.defaultPathRefused = viaDefault.status === 'blocked'
        if (viaDefault.status !== 'blocked') failures.push('the DEFAULT (no-argument) pattern load was accepted; a fresh install would then carry an unreviewed hint')

        // ---- 2. a TEMP REVIEWED copy of the SAME rules must load and route -------------
        // Only the review fields change; the cues are copied verbatim from the committed file,
        // so the probe is not inventing a mapping that happens to match its own prompt.
        const reviewed = {
          version: 1,
          status: 'reviewed',
          reviewedAt: recordedAt,
          reviewedBy: 'cold-start-probe (temp copy; NOT a review of the committed file)',
          rules: committedRaw.rules,
        }
        const reviewedPath = join(store, 'task-shape-patterns.reviewed.json')
        writeFileSync(reviewedPath, JSON.stringify(reviewed, null, 2) + '\n')
        const loaded = loadTaskShapePatterns(reviewedPath)
        observed.loader.reviewedOutcome = { status: loaded.status, code: loaded.code ?? null }
        checks.reviewedMappingLoaded = loaded.status === 'loaded'
        if (loaded.status !== 'loaded') {
          failures.push('a temp REVIEWED mapping was refused: ' + String(loaded.code))
        } else {
          const route = routeTaskShape(ROUTE_PROMPT, { patterns: loaded.patterns })
          observed.routing = {
            prompt: ROUTE_PROMPT,
            routeFamily: route.family,
            routeTool: route.family === null ? null : toolForTaskFamily(route.family),
            rationale: route.rationale ?? null,
          }
          checks.reviewedMappingRoutes = route.family !== null
          if (route.family === null) failures.push('the reviewed mapping routed no family for a cue-carrying prompt')
        }

        // ---- 3. the catalog line (R16) --------------------------------------------------
        // The registered set is the standard-contract tool names the package declares. Recorded
        // so the input is auditable and reproducible; no name is invented here.
        const standardNames = STANDARD_CONTRACTS.map(contract => contract.toolName)
        const catalogLine = buildOnDeviceCapabilityIndex({ registeredTools: standardNames, catalogModels: [] })
        observed.catalog = { inputToolCount: standardNames.length, inputTools: standardNames, line: catalogLine }
        checks.catalogLinePresent = catalogLine.trim().length > 0
        if (!checks.catalogLinePresent) failures.push('the R16 catalog line rendered empty for the declared standard tools')

        // ---- 4. cold start WITHOUT a hint (PROPOSED file, so no route) ------------------
        const noHint = buildColdStartDigest({ catalogLine })
        observed.digests.proposed = noHint
        checks.noHintOnProposed = count(noHint, 'Task shape:') === 0
        if (!checks.noHintOnProposed) failures.push('a routing hint appeared even though the committed mapping is PROPOSED')

        // ---- 5. cold start WITH the reviewed route (exactly one directive) --------------
        const route = observed.routing.routeFamily === null || observed.routing.routeFamily === undefined
          ? undefined
          : { family: observed.routing.routeFamily, tool: observed.routing.routeTool }
        const withHint = route === undefined ? '' : buildColdStartDigest({ catalogLine, route })
        observed.digests.reviewedRoute = withHint
        checks.exactlyOneDirective = count(withHint, 'Task shape:') === 1
        // The digest normalizes and may truncate the catalog line, so compare its head rather
        // than the whole string; an empty first line means the catalog line did not render.
        const firstLine = withHint.split('\n')[0].trim()
        checks.catalogLineInDigest = catalogLine.trim().length > 0
          && firstLine.length > 0
          && firstLine.includes(catalogLine.replace(/\s+/g, ' ').trim().slice(0, 40))
        checks.noUsageYet = /no usage yet/i.test(withHint)
        checks.noUseImperative = count(withHint, 'Use ') === 0
        checks.noUsageCounters = !/0 uses|0 failures/i.test(withHint)
        checks.noStarterArtifacts = !/agent_|workflow_/.test(withHint)
        checks.noInventedRule = !/^Rule: /m.test(withHint)
        const lineCount = withHint.length === 0 ? 0 : withHint.split('\n').length
        checks.withinCharBudget = withHint.length <= COLD_START_MAX_CHARS
        checks.withinLineBudget = lineCount <= COLD_START_MAX_LINES
        observed.digestMetrics = { chars: withHint.length, lines: lineCount, maxChars: COLD_START_MAX_CHARS, maxLines: COLD_START_MAX_LINES }

        if (!checks.exactlyOneDirective) failures.push('expected exactly one "Task shape:" directive, observed ' + String(count(withHint, 'Task shape:')))
        if (!checks.noUsageYet) failures.push('the digest omits the "no usage yet" evidence wording')
        if (!checks.noUseImperative) failures.push('the digest contains a "Use " imperative (the cold start must not force a pick)')
        if (!checks.noUsageCounters) failures.push('the digest contains usage counters ("0 uses"/"0 failures")')
        if (!checks.noStarterArtifacts) failures.push('the digest names an authored artifact (starter artifact) on a fresh install')
        if (!checks.noInventedRule) failures.push('the digest synthesized a Rule with no artifact shape supplied')
        if (!checks.withinCharBudget) failures.push('the digest exceeds ' + String(COLD_START_MAX_CHARS) + ' characters')
        if (!checks.withinLineBudget) failures.push('the digest exceeds ' + String(COLD_START_MAX_LINES) + ' lines')
        if (!checks.reviewedMappingRoutes) failures.push('no reviewed route was available, so the one-directive case could not be measured')
      }
    } catch (error) {
      blockedReasons.push('the probe threw while composing: ' + (error instanceof Error ? error.message : String(error)))
    }
  }

  // Clean up the throw-away store.
  try {
    rmSync(store, { recursive: true, force: true })
  } catch {
    // Best effort: the temp dir is outside the repo.
  }

  let status
  if (blockedReasons.length > 0) status = 'BLOCKED'
  else if (failures.length > 0) status = 'FAIL'
  else status = 'PASS'

  const artifact = {
    status,
    command: {
      argv: ['node', 'scripts/probe-cold-start.mjs', ...process.argv.slice(2)],
      script: 'scripts/probe-cold-start.mjs',
      node: process.version,
      platform: process.platform,
      outputFile: 'verification/results/decision-model/cold-start-probe.json',
      measuredAt: 'function level: buildOnDeviceCapabilityIndex -> buildColdStartDigest, plus the R23 pattern loader',
      notMeasured: 'the prompt-embedded section (needs a live Agent turn); this probe does not claim it',
    },
    fixtures: {
      store: 'empty temp dir (removed at the end)',
      committedPatterns: COMMITTED_PATTERNS,
      routePrompt: ROUTE_PROMPT,
      catalogInput: 'STANDARD_CONTRACTS tool names declared by the package',
    },
    checks,
    observed,
    blockedReasons,
    failures,
    recordedAt,
  }

  await mkdir(dirname(OUT_FILE), { recursive: true })
  await writeFile(OUT_FILE, JSON.stringify(artifact, null, 2) + '\n')

  console.log('probe-cold-start: ' + status)
  for (const reason of blockedReasons) console.log('  blocked: ' + reason)
  for (const failure of failures) console.log('  failed:  ' + failure)
  for (const [name, value] of Object.entries(checks)) console.log('  ' + (value === true ? 'PASS ' : 'FAIL ') + name)
  console.log('wrote ' + artifact.command.outputFile)

  process.exitCode = status === 'PASS' ? 0 : status === 'FAIL' ? 1 : 2
}

await main()
