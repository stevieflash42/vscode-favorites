import * as vscode from 'vscode'
import * as path from 'path'
import configMgr from '../helper/configMgr'
import { getCurrentResources, toRelativePath, isSameResource } from '../helper/util'
import { DEFAULT_GROUP } from '../enum'

export function toggleFolderOfActiveFile() {
  return vscode.commands.registerCommand('favorites.toggleFolderOfActiveFile', async () => {
    try {
      // Get active editor
      const editor = vscode.window.activeTextEditor
      if (!editor) {
        vscode.window.showInformationMessage('No active editor found')
        return
      }

      const resourceUri = editor.document.uri
      const folderUri = resourceUri.scheme === 'file'
        ? vscode.Uri.file(path.dirname(resourceUri.fsPath))
        : resourceUri
      const normalizedFolderPath = toRelativePath(folderUri)
      const currentGroup = ((await configMgr.get('currentGroup')) as string) || DEFAULT_GROUP

      // Get current resources
      const resources = await getCurrentResources()
      const resourceIndex = resources.findIndex(
        (r) => isSameResource(r.filePath, normalizedFolderPath) && r.group === currentGroup,
      )

      if (resourceIndex >= 0) {
        // Remove from favorites
        resources.splice(resourceIndex, 1)
        await configMgr.save('resources', resources)
        vscode.window.showInformationMessage('Removed folder from favorites')
      } else {
        // Add to favorites
        resources.push({ filePath: normalizedFolderPath, group: currentGroup })
        await configMgr.save('resources', resources)
        vscode.window.showInformationMessage('Added folder to favorites')
      }

      // Refresh favorites view
      await vscode.commands.executeCommand('favorites.nav.refresh')
    } catch (error) {
      console.error('Error toggling folder favorite:', error)
      vscode.window.showErrorMessage('Failed to toggle folder favorite status')
    }
  })
}
