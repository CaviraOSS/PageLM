import * as fs from 'node:fs';

const data = fs.readFileSync(0);

try {
  let text: string;
  if (process.argv[2] === 'pdf') {
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data, isEvalSupported: false, useSystemFonts: false, maxImageSize: 0 });
    try { text = (await parser.getText()).text; }
    finally { await parser.destroy(); }
  } else if (process.argv[2] === 'docx') {
    const [{ default: mammoth }, { default: JSZip }] = await Promise.all([import('mammoth'), import('jszip')]);
    const archive = await JSZip.loadAsync(data);
    const entries = Object.values(archive.files).filter(entry => !entry.dir);
    if (entries.length > 1024) throw new Error('too many document entries');
    let expanded = 0;
    for (const entry of entries) await new Promise<void>((resolve, reject) => {
      const stream = entry.nodeStream();
      stream.on('data', (chunk: Buffer) => {
        expanded += chunk.length;
        if (expanded > 8 * 1048576) { stream.pause(); reject(new Error('document expands too far')); }
      });
      stream.on('end', resolve);
      stream.on('error', reject);
    });
    text = (await mammoth.extractRawText({ buffer: data })).value;
  } else throw new Error('unsupported format');
  if (!text.trim() || text.length > 200000) throw new Error('invalid document');
  process.stdout.write(text);
} catch {
  process.exitCode = 1;
}
