import type { BlankPages } from './contracts'

export function validPageArrangement(pages: number[], originalCount: number, blanks: BlankPages): boolean {
  return Array.isArray(pages) && pages.length > 0 && new Set(pages).size === pages.length &&
    pages.every(page => {
      if (!Number.isSafeInteger(page) || page < 0) return false
      if (page < originalCount) return true
      const size = Object.hasOwn(blanks, page) ? blanks[page] : undefined
      return !!size && [size.width, size.height].every(dimension => Number.isFinite(dimension) && dimension > 0)
    })
}
