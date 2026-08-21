#!/usr/bin/env node

const fs = require('fs')
const path = require('path')
const os = require('os')

const repoRoot = path.resolve(__dirname, '..')
const extensionsDir = path.join(os.homedir(), '.vscode', 'extensions')
const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'))
const extId = `${pkg.publisher}.${pkg.name}-dev`
const targetPath = path.join(extensionsDir, extId)

if (fs.existsSync(targetPath)) {
  const lstat = fs.lstatSync(targetPath)
  if (lstat.isSymbolicLink()) {
    fs.unlinkSync(targetPath)
  } else {
    fs.rmSync(targetPath, { recursive: true, force: true })
  }
  console.log(`[unlink-extension] Removed dev link: ${targetPath}`)
} else {
  console.log(`[unlink-extension] No dev link found at ${targetPath}`)
}

// Restore any disabled marketplace versions
if (fs.existsSync(extensionsDir)) {
  const entries = fs.readdirSync(extensionsDir)
  const disabledMarketplace = entries.filter((e) => e.startsWith(`${pkg.publisher}.${pkg.name}-`) && e.endsWith('.disabled'))

  for (const disabled of disabledMarketplace) {
    const disabledPath = path.join(extensionsDir, disabled)
    const restoredPath = disabledPath.replace(/\.disabled$/, '')
    try {
      if (!fs.existsSync(restoredPath)) {
        fs.renameSync(disabledPath, restoredPath)
        console.log(`[unlink-extension] Restored marketplace version: ${disabled} -> ${path.basename(restoredPath)}`)
      }
    } catch (err) {
      console.warn(`[unlink-extension] Warning: Could not restore ${disabled}:`, err.message)
    }
  }
}

console.log(`\nNext step: In VS Code, run "Developer: Reload Window" (Ctrl+Shift+P / Cmd+Shift+P).`)
