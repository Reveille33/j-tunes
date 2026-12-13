/** One piece of a search box query. A phrase is text the user wrapped in quotes. */
export interface SearchPiece {
  text: string
  phrase: boolean
}

export interface SearchSnippet {
  source: 'notes' | 'file'
  before: string
  match: string
  after: string
  truncatedStart: boolean
  truncatedEnd: boolean
}

const SNIPPET_CONTEXT = 40

/**
 * Splits a search box string into words and quoted phrases.
 * A quote with no closing quote is ignored and the rest is read as words,
 * so the FTS expression never contains a raw quote.
 */
export function parseSearchInput(input: string): SearchPiece[] {
  const pieces: SearchPiece[] = []
  const src = input.trim()
  let i = 0
  while (i < src.length) {
    while (i < src.length && /\s/.test(src[i])) i += 1
    if (i >= src.length) break
    if (src[i] === '"') {
      const end = src.indexOf('"', i + 1)
      if (end === -1) {
        pushWords(pieces, src.slice(i + 1))
        break
      }
      const phrase = src.slice(i + 1, end).replace(/\s+/g, ' ').trim()
      if (phrase) pieces.push({ text: phrase, phrase: true })
      i = end + 1
      continue
    }
    let j = i
    while (j < src.length && !/\s/.test(src[j])) j += 1
    const word = src.slice(i, j)
    if (word) pieces.push({ text: word, phrase: false })
    i = j
  }
  return pieces
}

function pushWords(pieces: SearchPiece[], text: string): void {
  for (const word of text.split(/\s+/)) {
    if (word) pieces.push({ text: word, phrase: false })
  }
}

function findFold(haystack: string, needle: string): { index: number; length: number } | null {
  if (!needle) return null
  const index = haystack.toLowerCase().indexOf(needle.toLowerCase())
  if (index < 0) return null
  return { index, length: needle.length }
}

function flatten(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function windowAround(
  text: string,
  index: number,
  length: number,
  source: SearchSnippet['source']
): SearchSnippet {
  const start = Math.max(0, index - SNIPPET_CONTEXT)
  const end = Math.min(text.length, index + length + SNIPPET_CONTEXT)
  return {
    source,
    before: text.slice(start, index),
    match: text.slice(index, index + length),
    after: text.slice(index + length, end),
    truncatedStart: start > 0,
    truncatedEnd: end < text.length
  }
}

/**
 * A one-line excerpt when the query hit notes or the file name and not the title.
 * Title matches return null; the title already shows why the row is there.
 */
export function searchSnippet(
  episode: { title: string; description: string | null; filePath: string | null },
  query: string
): SearchSnippet | null {
  const pieces = parseSearchInput(query)
  if (pieces.length === 0) return null
  const missing = pieces.filter((piece) => findFold(episode.title, piece.text) == null)
  if (missing.length === 0) return null

  const description = episode.description ? flatten(episode.description) : ''
  const filePath = episode.filePath ? flatten(episode.filePath) : ''
  for (const piece of missing) {
    const inNotes = description ? findFold(description, piece.text) : null
    if (inNotes) return windowAround(description, inNotes.index, inNotes.length, 'notes')
    const inFile = filePath ? findFold(filePath, piece.text) : null
    if (inFile) return windowAround(filePath, inFile.index, inFile.length, 'file')
  }
  return null
}
