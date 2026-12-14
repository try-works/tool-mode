/**
 * R20: the bounded scope of a local Laya decision.
 *
 * JEV boundary: these tools are "System One, not a reasoner". They answer a BOUNDED judgment
 * over the supplied text (classification, yes/no, choice, ordinal). Generation, arithmetic,
 * dates, multi-hop reasoning and greeting/thanks judgments are OUT OF SCOPE: returning a
 * coin-flip answer there is worse than refusing (DEC-04).
 *
 * Detection is deliberately CONSERVATIVE: only direct question/imperative patterns fire, so a
 * document that merely CONTAINS an excluded word still passes when the predicate is bounded.
 *
 * @module scope
 */

/** The decision scope values the local v2 contracts declare. */
export type DecisionScope = 'in-scope' | 'out-of-scope'

/** One conservative excluded-class detector. */
interface ExcludedPattern {
  readonly reason: string
  readonly pattern: RegExp
}

/**
 * Direct question/imperative patterns only. A bare keyword in a document never fires; the
 * pattern must ask the excluded question (or give the excluded imperative).
 */
const EXCLUDED_PATTERNS: readonly ExcludedPattern[] = [
  {
    reason: 'greeting/thanks judgment',
    pattern: /\b(is|are|was|were)\b[^?]{0,60}?\b(a|an)\s+(greeting|greetings|salutation)\b/i,
  },
  {
    reason: 'greeting/thanks judgment',
    pattern: /\b(is|are)\b[^?]{0,60}?\b(a|an)\s+(thank[- ]?you|thanks)\b/i,
  },
  {
    reason: 'arithmetic',
    pattern: /\b(what('s| is)|calculate|compute|solve|evaluate)\b[^?]{0,80}\d+\s*[-+*/x×÷]\s*\d+/i,
  },
  {
    reason: 'arithmetic',
    pattern: /^\s*[\d(]+\s*[-+*/x×÷]\s*[\d(]+\s*=?\s*\??\s*$/,
  },
  {
    reason: 'arithmetic',
    pattern: /\d+\s*[-+*/x×÷]\s*\d+\s*=\s*\d+/,
  },
  {
    reason: 'date/time',
    pattern: /\b(what (date|day|time)|which (date|day)|when (was|is|will)|how many (days|hours|minutes)|current (date|time)|what day of the week)\b/i,
  },
  {
    reason: 'date/time',
    pattern: /\b\d{4}-\d{2}-\d{2}\b/,
  },
  {
    reason: 'multi-hop reasoning',
    pattern: /\b(multi[- ]?hop|multi[- ]?step|step[- ]by[- ]?step|chain of thought|reason through)\b/i,
  },
  {
    reason: 'generation',
    pattern: /^\s*(please\s+)?(write|compose|generate|draft|summari[sz]e|translate|rewrite|paraphrase|create)\b/i,
  },
  {
    reason: 'generation',
    pattern: /\b(write|compose|generate|draft|summari[sz]e|translate|rewrite|paraphrase|create)\b[^?]{0,100}?\b(haiku|poem|story|essay|article|email|letter|title|summary|sentence|paragraph|response)\b/i,
  },
]

/**
 * Classify one local decision request as in scope or out of scope.
 *
 * The PREDICATE is the judgment being asked; it is what the detector reads. The document text
 * is only used when no separate predicate is supplied (and even then only via the same direct
 * patterns), so a document that contains "thank you" is not mistaken for a greeting judgment.
 * @param text - the supplied document/state (fallback only when predicate is empty).
 * @param predicate - the bounded judgment/question being asked.
 * @returns 'in-scope' or 'out-of-scope'.
 */
export function scopeOf(text: string, predicate: string): DecisionScope {
  const asked = predicate.trim().length > 0 ? predicate : text
  const normalized = asked.replace(/\s+/g, ' ').trim()
  for (const excluded of EXCLUDED_PATTERNS) {
    if (excluded.pattern.test(normalized)) return 'out-of-scope'
  }
  return 'in-scope'
}
