/**
 * Extension version comparison for the update path.
 *
 * The Extensions page needs to know whether the version the source of record offers is
 * NEWER than the selected installed version. Only that answer turns the row into an
 * "Update" action; an equal or older available version must never look like an update.
 *
 * This is a bounded semver comparison for the numeric core plus prerelease identifiers
 * the catalog actually uses (no build metadata ordering, no ranges).
 *
 * @module extension-versions
 */

/** One parsed version: numeric core plus prerelease identifiers. */
interface ParsedVersion {
  readonly core: readonly number[]
  readonly prerelease: readonly string[]
}

function parse(version: string): ParsedVersion | null {
  const trimmed = version.trim()
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(trimmed)
  if (match === null) return null
  const prerelease = match[4] === undefined ? [] : match[4].split('.')
  return { core: [Number(match[1]), Number(match[2]), Number(match[3])], prerelease }
}

function comparePrerelease(left: readonly string[], right: readonly string[]): number {
  // No prerelease sorts AFTER any prerelease (1.0.0 > 1.0.0-rc.1).
  if (left.length === 0 && right.length === 0) return 0
  if (left.length === 0) return 1
  if (right.length === 0) return -1
  const length = Math.max(left.length, right.length)
  for (let index = 0; index < length; index += 1) {
    const l = left[index]
    const r = right[index]
    if (l === undefined) return -1
    if (r === undefined) return 1
    const lNumeric = /^\d+$/.test(l)
    const rNumeric = /^\d+$/.test(r)
    if (lNumeric && rNumeric) {
      const delta = Number(l) - Number(r)
      if (delta !== 0) return delta
    } else if (lNumeric !== rNumeric) {
      return lNumeric ? -1 : 1
    } else if (l !== r) {
      return l < r ? -1 : 1
    }
  }
  return 0
}

/**
 * Compare two extension versions by precedence.
 * @param left - one version.
 * @param right - the other version.
 * @returns negative when left < right, zero when equal, positive when left > right.
 * @throws Error when either version is not a parseable semantic version.
 */
export function compareExtensionVersions(left: string, right: string): number {
  const a = parse(left)
  const b = parse(right)
  if (a === null || b === null) throw new Error('compareExtensionVersions: not a semantic version (' + JSON.stringify(left) + ', ' + JSON.stringify(right) + ')')
  for (let index = 0; index < 3; index += 1) {
    const delta = (a.core[index] ?? 0) - (b.core[index] ?? 0)
    if (delta !== 0) return delta
  }
  return comparePrerelease(a.prerelease, b.prerelease)
}

/** What the page needs to render an update affordance. */
export interface ExtensionUpdateInfo {
  /** True ONLY when the available version is strictly newer than the installed one. */
  readonly updateAvailable: boolean
  /** The newer version to offer, or null. */
  readonly availableVersion: string | null
}

/**
 * Decide whether an update should be offered.
 * @param installedVersion - the version selected in the store, if any.
 * @param availableVersion - the version the source of record declares, if any.
 * @returns the update info; missing or unparseable versions yield no update.
 */
export function extensionUpdateInfo(
  installedVersion: string | null | undefined,
  availableVersion: string | null | undefined,
): ExtensionUpdateInfo {
  if (typeof installedVersion !== 'string' || installedVersion.length === 0) return { updateAvailable: false, availableVersion: null }
  if (typeof availableVersion !== 'string' || availableVersion.length === 0) return { updateAvailable: false, availableVersion: null }
  try {
    return compareExtensionVersions(availableVersion, installedVersion) > 0
      ? { updateAvailable: true, availableVersion }
      : { updateAvailable: false, availableVersion: null }
  } catch {
    return { updateAvailable: false, availableVersion: null }
  }
}
