import * as vscode from 'vscode'

import { Resource, FavoritesProvider } from '../provider/FavoritesProvider'
import configMgr from '../helper/configMgr'
import { reorderScopedResources } from '../helper/util'
import { DEFAULT_GROUP } from '../enum'

export function moveToTop(favoritesProvider: FavoritesProvider) {
  return vscode.commands.registerCommand('favorites.moveToTop', async function (value: Resource) {
    try {
      const currentGroup = ((await configMgr.get('currentGroup')) as string) || DEFAULT_GROUP
      await reorderScopedResources('top', value.value, currentGroup)
      favoritesProvider.refresh()
    } catch (error) {
      console.error('Error moving to top:', error)
      vscode.window.showErrorMessage('Failed to move resource to top')
    }
  })
}

