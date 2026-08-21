import * as vscode from 'vscode'

import { Resource } from '../provider/FavoritesProvider'
import configMgr from '../helper/configMgr'
import { getScopedResources, isSameResource } from '../helper/util'
import { DEFAULT_GROUP } from '../enum'

export function deleteFavorite() {
  return vscode.commands.registerCommand('favorites.deleteFavorite', async (value?: Resource | vscode.Uri) => {
    try {
      if (!value) {
        if (!vscode.window.activeTextEditor) {
          return vscode.window.showWarningMessage('You have to choose a resource first')
        }
        value = vscode.window.activeTextEditor.document.uri
      }

      const scoped = await getScopedResources()
      const targetPath = (value as Resource).value || (value as vscode.Uri).fsPath || (value as vscode.Uri).toString()
      const currentGroup = ((await configMgr.get('currentGroup')) as string) || DEFAULT_GROUP
      const hasWorkspace = !!(vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0)

      const wsMatches = scoped.workspace.some((r) => r.group === currentGroup && isSameResource(r.filePath, targetPath))
      const globalMatches = scoped.global.some((r) => r.group === currentGroup && isSameResource(r.filePath, targetPath))

      if (wsMatches && hasWorkspace) {
        const newWs = scoped.workspace
          .filter((r) => !(r.group === currentGroup && isSameResource(r.filePath, targetPath)))
          .map((r) => ({ filePath: r.filePath, group: r.group }))
        await configMgr.save('resources', newWs, vscode.ConfigurationTarget.Workspace)
      }

      if (globalMatches) {
        const newGlobal = scoped.global
          .filter((r) => !(r.group === currentGroup && isSameResource(r.filePath, targetPath)))
          .map((r) => ({ filePath: r.filePath, group: r.group }))
        await configMgr.save('resources', newGlobal, vscode.ConfigurationTarget.Global)
      }
    } catch (error) {
      console.error('Error deleting from favorites:', error)
      vscode.window.showErrorMessage('Failed to delete resource from favorites')
    }
  })
}

