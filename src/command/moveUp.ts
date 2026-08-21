import * as vscode from 'vscode'

import { Resource, FavoritesProvider } from '../provider/FavoritesProvider'
import configMgr from '../helper/configMgr'
import { reorderScopedResources } from '../helper/util'
import { DEFAULT_GROUP } from '../enum'

export function moveUp(favoritesProvider: FavoritesProvider) {
  return vscode.commands.registerCommand('favorites.moveUp', async function (value: Resource) {
    try {
      const currentGroup = ((await configMgr.get('currentGroup')) as string) || DEFAULT_GROUP
      await reorderScopedResources('up', value.value, currentGroup)
      favoritesProvider.refresh()
    } catch (error) {
      console.error('Error moving up:', error)
      vscode.window.showErrorMessage('Failed to move resource up')
    }
  })
}

