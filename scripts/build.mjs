import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
const worker = await build({
  entryPoints: ['src/matcher.ts'],
  bundle: true,
  minify: true,
  write: false,
  target: 'chrome120',
})
const bundle = await build({
  entryPoints: ['src/main.tsx'],
  bundle: true,
  minify: true,
  write: false,
  outfile: 'app.js',
  define: { MATCH_WORKER: JSON.stringify(worker.outputFiles[0].text) },
  loader: { '.woff2': 'dataurl', '.svg': 'dataurl' },
  target: 'chrome120',
  legalComments: 'inline',
})
const js = bundle.outputFiles.find((f) => f.path.endsWith('js')).text
const css = bundle.outputFiles.find((f) => f.path.endsWith('css')).text
await mkdir('dist', { recursive: true })
await writeFile(
  'dist/index.html',
  `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<link rel="icon" href="data:image/svg+xml;base64,${(await readFile('src/ledger-small.svg')).toString('base64')}">
<title>EvilLedger · 恶魔轮盘多人记弹器</title>
<style>${css}</style></head>
<body style="margin:0;background:#101014"><div id="root"></div>
<script>${js.replace(/<\/script/gi, '<\\/script')}</script>
</body></html>`,
)
const notices = []
for (const name of [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  '@fontsource-variable/space-grotesk',
]) {
  const license = await readFile('node_modules/' + name + '/LICENSE', 'utf8')
  notices.push(name + '\n' + license)
}
await writeFile('dist/licenses.txt', notices.join('\n\n'))
