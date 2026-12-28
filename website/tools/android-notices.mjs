import { readFile, writeFile } from 'node:fs/promises';

// The hosting project can be built from website/ alone. Keep standalone, script-free
// pages in public/ and check them against the canonical documents from the full repo.
const documents = [['privacy', 'PRIVACY_NOTICE'], ['terms', 'TERMS_OF_SERVICE']];

function inline(source) {
  return source.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replace(/\x60([^\x60]+)\x60/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/&lt;(https:\/\/[^\s]+?)&gt;/g, '<a href="$1">$1</a>');
}

for (const [route, name] of documents) {
  const source = await readFile(new URL('../../docs/' + name + '.md', import.meta.url), 'utf8');
  const [heading, ...blocks] = source.trim().replaceAll('\r\n', '\n').split(/\n\n+/);
  const title = inline(heading.replace(/^# /, ''));
  const body = blocks.map(block => block.startsWith('## ')
    ? '<h2>' + inline(block.slice(3)) + '</h2>'
    : '<p>' + inline(block).replaceAll('\n', '<br>') + '</p>').join('\n');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<link rel="icon" type="image/png" href="/assets/mizani-logo.png">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} for Android</title>
<style>
:root{color-scheme:light dark}
body{max-width:68ch;margin:auto;padding:1.5rem 5vw 4rem;font:1.05rem/1.65 system-ui;color:#17353d;background:#f7f5ee;overflow-wrap:anywhere}
h1,h2{font-family:Georgia,serif;font-weight:500;line-height:1.15;margin:1.5em 0 .5em}h1{font-size:clamp(2rem,6vw,3.4rem)}
a{color:#126455;text-underline-offset:.2em}nav{border-bottom:1px solid;padding-block:1rem}
@media(prefers-color-scheme:dark){body{background:#171a1c;color:#f0f3f3}a{color:#76d7c2}}
</style>
</head>
<body>
<nav aria-label="Mizani"><a href="/">Mizani</a> / Android</nav>
<main>
<h1>${title}</h1>
${body}
</main>
</body>
</html>
`;
  const file = new URL('../public/android-' + route + '.html', import.meta.url);
  if (process.argv.includes('--write')) await writeFile(file, html);
  else if ((await readFile(file, 'utf8')).replaceAll('\r\n', '\n') !== html) {
    throw new Error('Refresh Android notices with npm run notices:write');
  }
}
