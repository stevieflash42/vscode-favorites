import * as vscode from 'vscode'
import { getScopedResources, toRelativePath, isSameResource, isPathInWorkspace } from '../helper/util'
import configMgr from '../helper/configMgr'

export function addToFavoritesGroup() {
  return vscode.commands.registerCommand('favorites.addToFavoritesGroup', async (fileUri?: vscode.Uri) => {
    try {
      if (!fileUri) {
        if (!vscode.window.activeTextEditor) {
          return vscode.window.showWarningMessage('You have to choose a resource first')
        }
        fileUri = vscode.window.activeTextEditor.document.uri
      }

      // Get current groups
      const groups = (await configMgr.get('groups')) as string[]
      if (!groups || groups.length === 0) {
        return vscode.window.showErrorMessage('No groups found')
      }

      // Show quick pick to select group
      const selectedGroup = await vscode.window.showQuickPick(groups, {
        placeHolder: 'Select a group to add to',
      })

      if (!selectedGroup) {
        return // User canceled
      }

      const scoped = await getScopedResources()
      const newResource = toRelativePath(fileUri)

      // Check if the resource is already in the group
      if (scoped.merged.some((r) => isSameResource(r.filePath, newResource) && r.group === selectedGroup)) {
        return vscode.window.showInformationMessage('Resource already in this group')
      }

      const hasWorkspace = !!(vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0)
      const isWs = hasWorkspace && isPathInWorkspace(newResource)

      if (isWs) {
        const newWs = [...scoped.workspace, { filePath: newResource, group: selectedGroup }].map((r) => ({
          filePath: r.filePath,
          group: r.group,
        }))
        await configMgr.save('resources', newWs, vscode.ConfigurationTarget.Workspace)
      } else {
        const newGlobal = [...scoped.global, { filePath: newResource, group: selectedGroup }].map((r) => ({
          filePath: r.filePath,
          group: r.group,
        }))
        await configMgr.save('resources', newGlobal, vscode.ConfigurationTarget.Global)
      }

      // Switch current group to the selected group
      await configMgr.save('currentGroup', selectedGroup)

      // Refresh the favorites view
      await vscode.commands.executeCommand('favorites.nav.refresh')
      vscode.window.showInformationMessage(`Added to group: ${selectedGroup}`)
    } catch (error) {
      console.error('Error adding to favorites:', error)
      vscode.window.showErrorMessage('Failed to add resource to favorites')
    }
  })
}

