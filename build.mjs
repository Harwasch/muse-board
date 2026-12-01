import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const dir = new URL('./src/', import.meta.url);
const js = readdirSync(dir).filter(f => /^\d\d-.*\.js$/.test(f)).sort().map(f => `// ---- ${f} ----\n` + readFileSync(new URL(f, dir), 'utf8')).join('\n');
const shell = readFileSync(new URL('shell.html', dir), 'utf8');
const html = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n${shell.split('</style>')[0]}</style>\n</head>\n<body>\n${shell.split('</style>')[1]}\n<script>\n"use strict";\n${js.replace(/<\/script>/g, '<\\/script>')}\n</script>\n</body>\n</html>\n`;
for (const f of ['./muse-board.html', './index.html']) writeFileSync(new URL(f, import.meta.url), html);

console.log('bytes', html.length);
