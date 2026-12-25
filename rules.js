// Pure Just One rules and text helpers. No browser access, so the same code
// runs on the host screen and in tests.

export const MAX_PLAYERS = 10
export const MIN_PLAYERS = 3
export const TOTAL_CARDS = 13
export const CLUE_MS = 90000
export const COMPARE_MS = 10000
export const GUESS_MS = 90000
export const TURN_END_MS = 5500
export const MAX_CLUE_LENGTH = 24
export const MAX_GUESS_LENGTH = 40
export const MAX_NAME_LENGTH = 24

export function shuffle(items, rng = Math.random) {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Shuffle the full card pool and deal exactly 13 face-down cards. */
export function dealDeck(cards, rng = Math.random) {
  return shuffle(cards, rng).slice(0, TOTAL_CARDS).map((words, index) => ({
    id: 'c' + index + '-' + Math.floor(rng() * 1e6).toString(36),
    words: words.slice(0, 5)
  }))
}

/**
 * Official Just One score table.
 * 13 Perfect score! · 12 Incredible! · 11 Awesome! · 9-10 Wow, not bad at all!
 * 7-8 You're in the average. · 4-6 That's a good start. · 0-3 Try again.
 */
export function scoreFor(successCount) {
  const n = Math.max(0, Math.min(TOTAL_CARDS, Number(successCount) || 0))
  if (n === 13) return { score: n, title: 'Perfect score!', message: 'Can you do it again?' }
  if (n === 12) return { score: n, title: 'Incredible!', message: 'Your friends must be impressed!' }
  if (n === 11) return { score: n, title: 'Awesome!', message: "That's a score worth celebrating!" }
  if (n >= 9) return { score: n, title: 'Wow, not bad at all!', message: 'So close to awesome.' }
  if (n >= 7) return { score: n, title: "You're in the average.", message: 'Can you do better?' }
  if (n >= 4) return { score: n, title: "That's a good start.", message: 'Try again!' }
  return { score: n, title: 'Try again, and again, and again.', message: 'Every party starts somewhere.' }
}

/** How many clues each writer gives: 2 with exactly three players, otherwise 1. */
export function cluesPerWriter(participantCount) {
  return Number(participantCount) === 3 ? 2 : 1
}

/* ---------------------------- clue text ---------------------------- */

export function normalizeClue(raw) {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
}

/** Key used for comparing two clues. Case, outer punctuation and quotes are ignored. */
export function clueKey(raw) {
  let s = normalizeClue(raw)
  s = s.replace(/^[\s"'“”‘’()\[\]{}¿¡]+/, '').replace(/[\s"'“”‘’().,!?;:]+$/, '')
  return s || normalizeClue(raw)
}

/**
 * Conservative word-family keys. Catches regular plurals and simple verb forms
 * (Prince/Princes, Actor/Actors, Run/Running) so those clues cancel each other.
 * Irregular family pairs such as Prince/Princess are left to the table's
 * cancel/restore button during the compare phase.
 */
export function familyKeys(raw) {
  const base = clueKey(raw)
  const out = new Set([base])
  if (!/^[a-z]+$/.test(base) || base.length < 4) return out
  const candidates = new Set([base])
  const add = s => { if (s && s.length >= 3) candidates.add(s) }

  if (base.endsWith('ies') && base.length > 4) add(base.slice(0, -3) + 'y')
  else if (base.endsWith('s') && !base.endsWith('ss') && base.length > 3) add(base.slice(0, -1))
  if (base.endsWith('es') && base.length > 4) add(base.slice(0, -2))
  if (base.endsWith('xes') || base.endsWith('ches') || base.endsWith('shes') || base.endsWith('zes')) {
    add(base.slice(0, -2))
  }
  for (const suffix of ['ing', 'ed', 'er', 'est']) {
    if (base.endsWith(suffix) && base.length - suffix.length >= 3) {
      const stem = base.slice(0, -suffix.length)
      add(stem)
      // running -> runn -> run, stopped -> stopp -> stop
      if (/([b-df-hj-np-tv-z])\1$/.test(stem)) add(stem.slice(0, -1))
    }
  }
  for (const c of candidates) out.add(c)
  return out
}

export function sameClueFamily(a, b) {
  const ka = clueKey(a)
  const kb = clueKey(b)
  if (!ka || !kb) return false
  if (ka === kb) return true
  const fa = familyKeys(a)
  for (const k of familyKeys(b)) if (fa.has(k)) return true
  return false
}

/**
 * Validate one clue box against the mystery word.
 * A clue is one word; digits, acronyms, onomatopoeia and symbols count as words.
 */
export function validateClueInput(raw, mysteryWord) {
  const text = String(raw ?? '').trim().replace(/\s+/g, ' ')
  if (!text) return { ok: false, error: 'Write a clue.' }
  if (text.length > MAX_CLUE_LENGTH) {
    return { ok: false, error: `Keep it under ${MAX_CLUE_LENGTH} characters.` }
  }
  if (/\s/.test(text)) {
    return { ok: false, error: 'One word only. No spaces.' }
  }
  if (mysteryWord) {
    const wordKey = clueKey(mysteryWord)
    const textKey = clueKey(text)
    if (textKey && textKey === wordKey) {
      return { ok: false, error: "That's the mystery word itself." }
    }
    if (sameClueFamily(text, mysteryWord)) {
      return { ok: false, error: 'Too close to the mystery word. Pick another clue.' }
    }
  }
  return { ok: true, text }
}

export function validateGuess(raw) {
  const text = String(raw ?? '').trim().replace(/\s+/g, ' ')
  if (!text) return { ok: false, error: 'Type your guess or skip the turn.' }
  if (text.length > MAX_GUESS_LENGTH) {
    return { ok: false, error: `Keep guesses under ${MAX_GUESS_LENGTH} characters.` }
  }
  return { ok: true, text }
}

/**
 * Compare all clues and auto-cancel:
 *  - clues that are the mystery word or a close family variant (invalid), and
 *  - identical clues or variants from the same word family.
 * Returns a new array of clue objects with cancelled/reason fields set.
 * clues: [{ id, playerId, slot, text }]
 */
export function compareClues(clues, mysteryWord) {
  const list = (clues || []).map(c => ({
    ...c,
    cancelled: false,
    reason: null,
    autoCancelled: false,
    manual: false
  }))

  for (const clue of list) {
    const wordKey = clueKey(mysteryWord)
    const key = clueKey(clue.text)
    if (key && key === wordKey) {
      clue.cancelled = true
      clue.reason = 'The mystery word itself'
    } else if (sameClueFamily(clue.text, mysteryWord)) {
      clue.cancelled = true
      clue.reason = 'Too close to the mystery word'
    }
  }

  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]
      const b = list[j]
      const sameKey = clueKey(a.text) && clueKey(a.text) === clueKey(b.text)
      const sameFamily = !sameKey && sameClueFamily(a.text, b.text)
      if (!sameKey && !sameFamily) continue
      const reason = sameKey ? 'Same clue as another player' : 'Same word family as another player'
      for (const c of [a, b]) {
        if (!c.cancelled) {
          c.cancelled = true
          c.reason = reason
        }
        c.autoCancelled = true
      }
    }
  }
  return list
}

/** Flip one clue's cancelled state by hand (table judgment during compare). */
export function toggleClueCancelled(clue) {
  const next = !clue.cancelled
  return {
    ...clue,
    cancelled: next,
    reason: next ? 'Cancelled by the table' : null,
    manual: true
  }
}

export function survivingClues(clues) {
  return (clues || []).filter(c => !c.cancelled)
}
