#!/usr/bin/env node

const fs = require('fs')
const path = require('path')
const os = require('os')

const repoRoot = path.resolve(__dirname, '..')
const extensionsDir = path.join(os.homedir(), '.vscode', 'extensions')
const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'))
const extId = `${pkg.publisher}.${pkg.name}-dev`
const targetPath = path.join(extensionsDir, extId)

if (!fs.existsSync(extensionsDir)) {
  fs.mkdirSync(extensionsDir, { recursive: true })
}

// Check for existing dev link or conflicting installed version
if (fs.existsSync(targetPath)) {
  const lstat = fs.lstatSync(targetPath)
  if (lstat.isSymbolicLink()) {
    fs.unlinkSync(targetPath)
  } else {
    fs.rmSync(targetPath, { recursive: true, force: true })
  }
}

// Also check if a marketplace version exists and disable it with .disabled suffix to prevent conflicts
const entries = fs.readdirSync(extensionsDir)
const installedMarketplace = entries.filter(
  (e) => e.startsWith(`${pkg.publisher}.${pkg.name}-`) && !e.endsWith('-dev') && !e.endsWith('.disabled'),
)

for (const installed of installedMarketplace) {
  const installedPath = path.join(extensionsDir, installed)
  const disabledPath = `${installedPath}.disabled`
  try {
    if (!fs.existsSync(disabledPath)) {
      fs.renameSync(installedPath, disabledPath)
      console.log(`[link-extension] Disabled installed marketplace version: ${installed} -> ${installed}.disabled`)
    }
  } catch (err) {
    console.warn(`[link-extension] Warning: Could not disable ${installed}:`, err.message)
  }
}

// Create junction on Windows (no admin rights needed), dir symlink on POSIX
const symlinkType = process.platform === 'win32' ? 'junction' : 'dir'
fs.symlinkSync(repoRoot, targetPath, symlinkType)

console.log(`[link-extension] Successfully linked:`)
console.log(`  From: ${repoRoot}`)
console.log(`  To:   ${targetPath}`)
console.log(`\nNext step: In VS Code, run "Developer: Reload Window" (Ctrl+Shift+P / Cmd+Shift+P) to activate local build.`)
