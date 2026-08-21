import * as vscode from 'vscode'

import { Resource } from '../provider/FavoritesProvider'
import configMgr from '../helper/configMgr'
import { getCurrentResources, isSameResource } from '../helper/util'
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

      const previousResources = await getCurrentResources()
      const targetPath = (value as Resource).value || (value as vscode.Uri).fsPath || (value as vscode.Uri).toString()
      const currentGroup = ((await configMgr.get('currentGroup')) as string) || DEFAULT_GROUP

      await configMgr.save(
        'resources',
        previousResources.filter((r) => {
          if (r.group === currentGroup && isSameResource(r.filePath, targetPath)) {
            return false
          }
          return true
        }),
      )
    } catch (error) {
      console.error('Error deleting from favorites:', error)
      vscode.window.showErrorMessage('Failed to delete resource from favorites')
    }
  })
}
