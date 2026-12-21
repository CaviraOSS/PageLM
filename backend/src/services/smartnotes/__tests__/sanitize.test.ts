import { describe, it, expect } from 'vitest'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { sanitizeText } from '../sanitize'

describe('sanitizeText', () => {
  it('keeps Latin-1 letters used by Spanish, French and German notes', () => {
    expect(sanitizeText('La función de la señal: élève, Straße, über')).toBe(
      'La función de la señal: élève, Straße, über'
    )
  })

  it('composes decomposed accents before filtering', () => {
    // "e" + U+0301 must become U+00E9, not a bare "e" with the mark dropped
    expect(sanitizeText('cafe\u0301')).toBe('caf\u00e9')
  })

  it('keeps WinAnsi punctuation produced by the model', () => {
    expect(sanitizeText('\u201cNotes\u201d \u2013 5\u20ac \u2022 item')).toBe(
      '\u201cNotes\u201d \u2013 5\u20ac \u2022 item'
    )
  })

  it('still maps arrows and superscripts and drops what Helvetica cannot encode', () => {
    expect(sanitizeText('a \u2192 b, x\u00b2')).toBe('a -> b, x^2')
    expect(sanitizeText('abc \u0645\u0631\u062d\u0628\u0627 \u4e2d\u6587')).toBe('abc  ')
  })

  it('produces text the standard Helvetica font can draw', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedStandardFont(StandardFonts.Helvetica)
    const page = doc.addPage()
    const input = 'Funci\u00f3n \u201cgrad\u201d \u20ac \u2192 \u0645\u0631\u062d\u0628\u0627 \u2603'
    expect(() => page.drawText(sanitizeText(input), { font })).not.toThrow()
  })
})
