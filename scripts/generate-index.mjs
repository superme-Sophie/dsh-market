#!/usr/bin/env node
/**
 * Generate the plugin market index (format 1) for this repository.
 *
 * Reads market.config.json and every packages/<dir> that contains a
 * package.json plus a market.json, pins the versions to the current HEAD
 * commit, and writes index.json next to this script's parent.
 *
 * Usage: node scripts/generate-index.mjs
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const configPath = path.join(repoRoot, 'market.config.json')
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'))

if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(config.owner) || config.owner === 'OWNER') {
  console.error('market.config.json: set "owner" to your GitHub user or organization name first.')
  process.exit(1)
}
if (!/^[A-Za-z0-9._-]+$/.test(config.repo)) {
  console.error('market.config.json: "repo" must be a GitHub repository name.')
  process.exit(1)
}

const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim()
if (!/^[0-9a-f]{40}$/.test(head)) {
  console.error(`git rev-parse HEAD returned ${JSON.stringify(head)}; expected a 40-hex commit SHA.`)
  process.exit(1)
}
const commitTime = Number(
  execFileSync('git', ['log', '-1', '--format=%ct', head], { cwd: repoRoot, encoding: 'utf8' }).trim(),
)
if (!Number.isInteger(commitTime) || commitTime < 0) {
  console.error(`Commit time ${JSON.stringify(commitTime)} is not a Unix-seconds integer.`)
  process.exit(1)
}

const repositoryUrl = `https://github.com/${config.owner}/${config.repo}`
const packagesDir = path.join(repoRoot, 'packages')
const plugins = []
for (const dir of fs.readdirSync(packagesDir, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue
  const pkgDir = path.join(packagesDir, dir.name)
  const manifestPath = path.join(pkgDir, 'package.json')
  const marketPath = path.join(pkgDir, 'market.json')
  if (!fs.existsSync(manifestPath)) continue
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  if (!manifest.dsh?.bundle) continue
  const market = fs.existsSync(marketPath) ? JSON.parse(fs.readFileSync(marketPath, 'utf8')) : {}
  const readLocale = (language) => {
    const file = path.join(pkgDir, 'locale', `${language}.json`)
    if (!fs.existsSync(file)) return undefined
    return JSON.parse(fs.readFileSync(file, 'utf8'))?.meta
  }
  const en = readLocale('en')
  const zh = readLocale('zh')
  if (!en?.title || !zh?.title || !en.description || !zh.description) {
    console.error(`${dir.name}: locale/en.json and locale/zh.json must each declare meta.title and meta.description.`)
    process.exit(1)
  }
  const icon = fs.readFileSync(path.join(pkgDir, 'icon.svg'))
  if (icon.byteLength > 32 * 1024) {
    console.error(`${dir.name}/icon.svg exceeds the 32 KiB inline icon limit.`)
    process.exit(1)
  }
  plugins.push({
    name: manifest.name,
    title: { en: en.title, zh: zh.title },
    description: { en: en.description, zh: zh.description },
    icon: `data:image/svg+xml;base64,${icon.toString('base64')}`,
    author: config.author,
    homepage: repositoryUrl,
    repository: { url: repositoryUrl, directory: path.posix.join('packages', dir.name) },
    metadata: {
      ...market.category === undefined ? {} : { category: market.category },
      keywords: market.keywords ?? [],
      ...market.labels === undefined ? {} : { labels: market.labels },
    },
    versions: [
      {
        version: manifest.version,
        publishTimestamp: commitTime,
        source: { type: 'git', url: repositoryUrl, commit: head, path: path.posix.join('packages', dir.name) },
        engines: { dsh: '>=0.2.0' },
      },
    ],
  })
}

if (plugins.length === 0) {
  console.error('No plugin packages found under packages/.')
  process.exit(1)
}

const index = {
  format: 1,
  title: config.title,
  description: config.description,
  metadata: {
    categories: config.categories ?? {},
    labels: config.labels ?? {},
  },
  plugins,
}

const target = path.join(repoRoot, 'index.json')
fs.writeFileSync(target, JSON.stringify(index, null, 2) + '\n', 'utf8')
console.log(`Wrote ${target} with ${plugins.length} plugin(s) pinned to ${head.slice(0, 12)}.`)
