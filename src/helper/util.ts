import * as vscode from 'vscode'
import * as path from 'path'
import * as os from 'os'
import { ItemInSettingsJson } from '../model'
import { DEFAULT_GROUP } from '../enum'
import configMgr from './configMgr'
import type { GitExtension, Repository, API } from '../git'

export function getSingleRootPath(): string {
  if (!vscode.workspace.workspaceFolders || vscode.workspace.workspaceFolders.length === 0) {
    return ''
  }
  return vscode.workspace.workspaceFolders[0].uri.fsPath
}

export function isMultiRoots(): boolean {
  return !!(vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 1)
}

export function hasRoot(): boolean {
  return !!(vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0)
}

export function isUriString(filePath: string): boolean {
  if (!filePath || typeof filePath !== 'string') {
    return false
  }
  if (/^[A-Za-z]:[/\\]/.test(filePath) || filePath.startsWith('~') || filePath.startsWith('${')) {
    return false
  }
  return !!filePath.match(/^[A-Za-z][A-Za-z0-9+-.]*:/)
}

export function expandVariables(filePath: string): string {
  if (!filePath || typeof filePath !== 'string') {
    return ''
  }

  let expanded = filePath

  // Expand ~ or ${userHome}
  if (expanded === '~' || expanded === '${userHome}') {
    return os.homedir()
  }
  if (expanded.startsWith('~/') || expanded.startsWith('~\\')) {
    expanded = path.join(os.homedir(), expanded.slice(2))
  } else if (expanded.startsWith('${userHome}/') || expanded.startsWith('${userHome}\\')) {
    expanded = path.join(os.homedir(), expanded.slice('${userHome}'.length + 1))
  }

  // Expand ${workspaceFolder}
  if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
    const rootPath = vscode.workspace.workspaceFolders[0].uri.fsPath
    if (expanded === '${workspaceFolder}') {
      return rootPath
    }
    if (expanded.startsWith('${workspaceFolder}/') || expanded.startsWith('${workspaceFolder}\\')) {
      expanded = path.join(rootPath, expanded.slice('${workspaceFolder}'.length + 1))
    }
  }

  // Expand Windows environment variables like %USERPROFILE% or %APPDATA%
  if (process.platform === 'win32') {
    expanded = expanded.replace(/%([^%]+)%/g, (_, n) => process.env[n] || `%${n}%`)
  }

  // Expand Unix environment variables like $HOME or ${HOME}
  expanded = expanded.replace(/\$([A-Za-z_][A-Za-z0-9_]*)|\${([A-Za-z_][A-Za-z0-9_]*)}/g, (_, a, b) => {
    const varName = a || b
    return process.env[varName] !== undefined ? process.env[varName]! : `$${varName}`
  })

  return expanded
}

export function resolveResourcePath(filePath: string): string {
  if (!filePath || typeof filePath !== 'string') {
    return ''
  }
  if (isUriString(filePath)) {
    return filePath
  }
  const expanded = expandVariables(filePath)
  if (path.isAbsolute(expanded)) {
    return path.normalize(expanded)
  }
  if (!vscode.workspace.workspaceFolders || vscode.workspace.workspaceFolders.length === 0) {
    return path.resolve(expanded)
  }

  // Multi-root: check if filePath starts with a workspace folder name
  if (vscode.workspace.workspaceFolders.length > 1) {
    const fs = require('fs')
    for (const folder of vscode.workspace.workspaceFolders) {
      const prefixSlash = `${folder.name}/`
      const prefixBackslash = `${folder.name}\\`
      if (expanded.startsWith(prefixSlash) || expanded.startsWith(prefixBackslash)) {
        const subPath = expanded.substring(folder.name.length + 1)
        const candidate = path.resolve(folder.uri.fsPath, subPath)
        try {
          if (fs.existsSync(candidate)) {
            return candidate
          }
        } catch {
          // ignore
        }
      }
    }

    // Check if the relative path exists under any workspace folder
    for (const folder of vscode.workspace.workspaceFolders) {
      const candidate = path.resolve(folder.uri.fsPath, expanded)
      try {
        if (fs.existsSync(candidate)) {
          return candidate
        }
      } catch {
        // ignore
      }
    }
  }

  return path.resolve(vscode.workspace.workspaceFolders[0].uri.fsPath, expanded)
}

export function pathResolve(filePath: string): string {
  return resolveResourcePath(filePath)
}

export function getResourceUri(filePath: string): vscode.Uri {
  if (isUriString(filePath)) {
    return vscode.Uri.parse(filePath)
  }
  return vscode.Uri.file(resolveResourcePath(filePath))
}

export function toRelativePath(uriOrFsPath: vscode.Uri | string): string {
  let fsPath = ''
  if (typeof uriOrFsPath === 'object' && uriOrFsPath && 'scheme' in uriOrFsPath) {
    if (uriOrFsPath.scheme !== 'file') {
      return uriOrFsPath.toString()
    }
    fsPath = uriOrFsPath.fsPath
  } else {
    fsPath = String(uriOrFsPath)
    if (isUriString(fsPath)) {
      return fsPath
    }
  }

  if (!vscode.workspace.workspaceFolders || vscode.workspace.workspaceFolders.length === 0) {
    return fsPath
  }

  const isWin = process.platform === 'win32' || /^[A-Za-z]:/.test(fsPath)

  if (vscode.workspace.workspaceFolders.length > 1) {
    for (const folder of vscode.workspace.workspaceFolders) {
      const folderFsPath = path.normalize(folder.uri.fsPath)
      const normalizedFsPath = path.normalize(fsPath)
      const matches = isWin
        ? normalizedFsPath.toLowerCase().startsWith(folderFsPath.toLowerCase())
        : normalizedFsPath.startsWith(folderFsPath)

      if (matches) {
        const rel = path.relative(folderFsPath, normalizedFsPath)
        const relForward = rel.replace(/\\/g, '/')
        return relForward ? `${folder.name}/${relForward}` : folder.name
      }
    }
    return fsPath
  }

  const rootPath = path.normalize(vscode.workspace.workspaceFolders[0].uri.fsPath)
  const normalizedFsPath = path.normalize(fsPath)
  const matches = isWin
    ? normalizedFsPath.toLowerCase().startsWith(rootPath.toLowerCase())
    : normalizedFsPath.startsWith(rootPath)

  if (matches) {
    const rel = path.relative(rootPath, normalizedFsPath)
    return rel.replace(/\\/g, '/')
  }

  return fsPath
}

export function isSameResource(path1: string, path2: string): boolean {
  if (path1 === path2) {
    return true
  }
  const isUri1 = isUriString(path1)
  const isUri2 = isUriString(path2)
  if (isUri1 || isUri2) {
    return path1 === path2
  }
  const resolved1 = path.normalize(resolveResourcePath(path1))
  const resolved2 = path.normalize(resolveResourcePath(path2))
  const isWin = process.platform === 'win32' || /^[A-Za-z]:/.test(resolved1) || /^[A-Za-z]:/.test(resolved2)
  if (isWin) {
    return resolved1.toLowerCase() === resolved2.toLowerCase()
  }
  return resolved1 === resolved2
}

export async function getCurrentResources(): Promise<Array<ItemInSettingsJson>> {
  const resources = ((await configMgr.get('resources')) as Array<ItemInSettingsJson | string>) || []
  const newResources: Array<ItemInSettingsJson> = resources.map((item) => {
    if (typeof item == 'string') {
      return { filePath: item, group: DEFAULT_GROUP } as ItemInSettingsJson
    } else {
      return item
    }
  })
  return newResources
}

export function replaceArrayElements<T>(array: Array<T>, targetId: number, sourceId: number): Array<T> {
  return array.reduce(
    (resultArray: T[], element, id, originalArray) => [
      ...resultArray,
      id === targetId ? originalArray[sourceId] : id === sourceId ? originalArray[targetId] : element,
    ],
    [] as T[],
  )
}

export function getGitApi(): API | null {
  const gitExtension = vscode.extensions.getExtension<GitExtension>('vscode.git')
  if (!gitExtension) {
    return null
  }
  if (!gitExtension.exports || !gitExtension.exports.getAPI(1)) {
    return null
  }
  return gitExtension.exports.getAPI(1)
}

export function getGitRepositories(): Repository[] | null {
  const gitApi = getGitApi()
  if (!gitApi || !gitApi.repositories || !gitApi.repositories.length) {
    return null
  }

  return gitApi.repositories
}

export function getFirstGitRepository(): Repository | null {
  const res = getGitRepositories()
  if (!res || !res.length) {
    return null
  }
  return res[0]
}

export function getGitBranchName(): string | null {
  const repo = getFirstGitRepository()
  if (!repo || !repo.state || !repo.state.HEAD || !repo.state.HEAD.name) {
    return null
  }
  return repo.state.HEAD.name
}
