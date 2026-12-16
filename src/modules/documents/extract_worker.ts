import * as fs from 'node:fs';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';

const data = fs.readFileSync(0);

try {
  let text: string;
  if (process.argv[2] === 'pdf') {
    const parser = new PDFParse({ data, isEvalSupported: false, useSystemFonts: false, maxImageSize: 0 });
    try { text = (await parser.getText()).text; }
    finally { await parser.destroy(); }
  } else if (process.argv[2] === 'docx') {
    text = (await mammoth.extractRawText({ buffer: data })).value;
  } else throw new Error('unsupported format');
  if (!text.trim() || text.length > 200000) throw new Error('invalid document');
  process.stdout.write(text);
} catch {
  process.exitCode = 1;
}
