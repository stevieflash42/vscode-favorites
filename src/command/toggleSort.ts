import * as vscode from 'vscode'

import { Resource, FavoritesProvider } from '../provider/FavoritesProvider'
import configMgr from '../helper/configMgr'

export function toggleSort(favoritesProvider: FavoritesProvider) {
  return vscode.commands.registerCommand('favorites.nav.sort', async function (value: Resource) {
    const config = vscode.workspace.getConfiguration('favorites')
    const sort = <string>config.get('sortOrder')

    let nextSort = 'ASC'
    if (sort === 'MANUAL') {
      nextSort = 'ASC'
    } else if (sort === 'ASC') {
      nextSort = 'DESC'
    } else if (sort === 'DESC') {
      nextSort = 'FILETYPE'
    } else {
      nextSort = 'ASC'
    }

    await configMgr.save('sortOrder', nextSort)
    favoritesProvider.refresh()
  })
}

