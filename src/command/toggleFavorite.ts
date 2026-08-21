import * as vscode from 'vscode'
import configMgr from '../helper/configMgr'
import { getScopedResources, toRelativePath, isSameResource, isPathInWorkspace } from '../helper/util'
import { DEFAULT_GROUP } from '../enum'

export function toggleFavorite() {
  return vscode.commands.registerCommand('favorites.toggleFavorite', async () => {
    try {
      const editor = vscode.window.activeTextEditor
      if (!editor) {
        vscode.window.showInformationMessage('No active editor found')
        return
      }

      const resourceUri = editor.document.uri
      const resourcePath = toRelativePath(resourceUri)
      const currentGroup = ((await configMgr.get('currentGroup')) as string) || DEFAULT_GROUP
      const hasWorkspace = !!(vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0)

      const scoped = await getScopedResources()
      const wsIdx = scoped.workspace.findIndex((r) => isSameResource(r.filePath, resourcePath) && r.group === currentGroup)
      const globalIdx = scoped.global.findIndex((r) => isSameResource(r.filePath, resourcePath) && r.group === currentGroup)

      if (wsIdx >= 0 || globalIdx >= 0) {
        if (wsIdx >= 0 && hasWorkspace) {
          const newWs = scoped.workspace.filter((_, idx) => idx !== wsIdx).map((r) => ({ filePath: r.filePath, group: r.group }))
          await configMgr.save('resources', newWs, vscode.ConfigurationTarget.Workspace)
        }
        if (globalIdx >= 0) {
          const newGlobal = scoped.global.filter((_, idx) => idx !== globalIdx).map((r) => ({ filePath: r.filePath, group: r.group }))
          await configMgr.save('resources', newGlobal, vscode.ConfigurationTarget.Global)
        }
        vscode.window.showInformationMessage('Removed from favorites')
      } else {
        const isWs = hasWorkspace && isPathInWorkspace(resourcePath)
        if (isWs) {
          const newWs = [...scoped.workspace, { filePath: resourcePath, group: currentGroup }].map((r) => ({
            filePath: r.filePath,
            group: r.group,
          }))
          await configMgr.save('resources', newWs, vscode.ConfigurationTarget.Workspace)
        } else {
          const newGlobal = [...scoped.global, { filePath: resourcePath, group: currentGroup }].map((r) => ({
            filePath: r.filePath,
            group: r.group,
          }))
          await configMgr.save('resources', newGlobal, vscode.ConfigurationTarget.Global)
        }
        vscode.window.showInformationMessage('Added to favorites')
      }

      await vscode.commands.executeCommand('favorites.nav.refresh')
    } catch (error) {
      console.error('Error toggling favorite:', error)
      vscode.window.showErrorMessage('Failed to toggle favorite status')
    }
  })
}

