/** Convert RGB bytes to a perceptual gray level, keeping white and black exact. */
export function printGrayLevel(red: number, green: number, blue: number): number {
  return (77 * red + 150 * green + 29 * blue + 128) >>> 8
}
