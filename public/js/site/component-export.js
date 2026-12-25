// What visitors take away from a component: all files as one text, a .zip, or a prompt for an AI assistant.
// Pure helpers (no DOM, no network).

export function bundleText(files) {
  if (files.length === 1) return files[0].source;
  return files.map((f) => {
    const header = /\.html?$/i.test(f.path) ? `<!-- ${f.path} -->`
      : /\.(css|jsonc?)$/i.test(f.path) ? `/* ${f.path} */` : `// ${f.path}`;
    return `${header}\n${f.source.replace(/\s+$/, '')}\n`;
  }).join('\n');
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes) => (bytes.reduce((c, b) => CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

// Uncompressed ("stored") ZIP with UTF-8 names; component sources are small, so no library is needed.
export function zipFiles(files) {
  const encoder = new TextEncoder();
  const u16 = (n) => [n & 0xff, (n >>> 8) & 0xff];
  const u32 = (n) => [...u16(n & 0xffff), ...u16(n >>> 16)];
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.path.replace(/^\.?\//, ''));
    const data = encoder.encode(file.source);
    // version 20, UTF-8 flag, stored, time 0, date 1980-01-01
    const common = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc32(data)), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)];
    parts.push(new Uint8Array([...u32(0x04034b50), ...common]), name, data);
    directory.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...common, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), name);
    offset += 30 + name.length + data.length;
  }
  const size = directory.reduce((n, p) => n + p.length, 0);
  parts.push(...directory, new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(size), ...u32(offset), ...u16(0)]));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => { out.set(p, at); return at + p.length; }, 0);
  return out;
}

export function buildAiPrompt({ title, summary, format, dependencies, files, host, pageUrl }) {
  const deps = Object.entries(dependencies || {}).map(([k, v]) => `${k}@${v}`).join(', ');
  const blocks = files.map((f) => {
    // The fence must be longer than any run of backticks inside the file.
    const longest = Math.max(2, ...(f.source.match(/`+/g) || []).map((s) => s.length));
    const fence = '`'.repeat(longest + 1);
    const lang = f.path.split('.').pop().toLowerCase();
    return `### ${f.path}\n\n${fence}${lang}\n${f.source.replace(/\s+$/, '')}\n${fence}`;
  });
  return [
    `Add the "${title}" UI component to my project.`,
    '',
    `It comes from ${host}, the portfolio of Belal Amr Mohamed, and is MIT licensed.${pageUrl ? ` Component page: ${pageUrl}` : ''}`,
    summary ? `What it does: ${summary}` : null,
    `Framework of the code below: ${format}.`,
    deps ? `Dependencies it was written with: ${deps}.` : null,
    '',
    'Please:',
    '1. Look at my project first (framework, language, styling, file layout). If you cannot tell, ask me.',
    "2. Adapt the code to match my project's framework and conventions rather than pasting it unchanged.",
    "3. Replace the sample text, links and data with my project's own, and fit its colors and fonts.",
    '4. Keep the behavior, keyboard and screen reader support, responsive layout and reduced-motion handling.',
    '5. List the files you added or changed and any dependencies to install.',
    '',
    `## Files (${files.length})`,
    '',
    blocks.join('\n\n'),
    '',
  ].filter((line) => line !== null).join('\n');
}
