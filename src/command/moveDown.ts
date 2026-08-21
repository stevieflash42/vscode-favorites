import * as vscode from 'vscode'

import { Resource, FavoritesProvider } from '../provider/FavoritesProvider'
import configMgr from '../helper/configMgr'
import { reorderScopedResources } from '../helper/util'
import { DEFAULT_GROUP } from '../enum'

export function moveDown(favoritesProvider: FavoritesProvider) {
  return vscode.commands.registerCommand('favorites.moveDown', async function (value: Resource) {
    try {
      const currentGroup = ((await configMgr.get('currentGroup')) as string) || DEFAULT_GROUP
      await reorderScopedResources('down', value.value, currentGroup)
      favoritesProvider.refresh()
    } catch (error) {
      console.error('Error moving down:', error)
      vscode.window.showErrorMessage('Failed to move resource down')
    }
  })
}

