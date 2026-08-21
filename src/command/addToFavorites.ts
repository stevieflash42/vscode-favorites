import * as vscode from 'vscode'
import { getScopedResources, toRelativePath, isSameResource, isPathInWorkspace } from '../helper/util'
import configMgr from '../helper/configMgr'
import { DEFAULT_GROUP } from '../enum'

export function addToFavorites() {
  return vscode.commands.registerCommand('favorites.addToFavorites', async (fileUri?: vscode.Uri) => {
    try {
      if (!fileUri) {
        if (!vscode.window.activeTextEditor) {
          return vscode.window.showWarningMessage('You have to choose a resource first')
        }
        fileUri = vscode.window.activeTextEditor.document.uri
      }

      const scoped = await getScopedResources()
      const newResource = toRelativePath(fileUri)
      const currentGroup = ((await configMgr.get('currentGroup')) as string) || DEFAULT_GROUP

      if (scoped.merged.some((r) => isSameResource(r.filePath, newResource) && r.group === currentGroup)) {
        return
      }

      const hasWorkspace = !!(vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0)
      const isWs = hasWorkspace && isPathInWorkspace(newResource)

      if (isWs) {
        const newWs = [...scoped.workspace, { filePath: newResource, group: currentGroup }].map((r) => ({
          filePath: r.filePath,
          group: r.group,
        }))
        await configMgr.save('resources', newWs, vscode.ConfigurationTarget.Workspace)
      } else {
        const newGlobal = [...scoped.global, { filePath: newResource, group: currentGroup }].map((r) => ({
          filePath: r.filePath,
          group: r.group,
        }))
        await configMgr.save('resources', newGlobal, vscode.ConfigurationTarget.Global)
      }

      const groups = (await configMgr.get('groups')) as string[]
      if (!groups || groups.length === 0) {
        await configMgr.save('groups', [DEFAULT_GROUP])
      }
    } catch (error) {
      console.error('Error adding to favorites:', error)
      vscode.window.showErrorMessage('Failed to add resource to favorites')
    }
  })
}

