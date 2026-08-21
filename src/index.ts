import * as vscode from 'vscode'
import * as path from 'path'
import { FavoritesProvider } from './provider/FavoritesProvider'
import { GroupCommandProvider } from './provider/GroupCommandProvider'
import configMgr from './helper/configMgr'
import { resolveResourcePath, toRelativePath, isSameResource, getScopedResources } from './helper/util'

import {
  addToFavorites,
  addToFavoritesGroup,
  addNewGroup,
  deleteFavorite,
  toggleFavorite,
  toggleFolderOfActiveFile,
  moveUp,
  moveDown,
  moveToTop,
  moveToBottom,
  refresh,
  toggleSort,
  changeGroup,
  revealInOS_mac,
  revealInOS_windows,
  revealInOS_other,
  revealInSideBar,
  openToSide,
  open,
} from './command'

// this method is called when your extension is activated
// your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {
  // Use the console to output diagnostic information (console.log) and errors (console.error)
  // This line of code will only be executed once when your extension is activated
  console.log('Congratulations, your extension "favorites" is now active!')

  vscode.commands.executeCommand('setContext', 'ext:allFavoriteViews', ['favorites', 'favorites-full-view'])

  const favoritesProvider = new FavoritesProvider()
  const groupCommandProvider = new GroupCommandProvider()

  configMgr.onConfigChange(() => {
    favoritesProvider.refresh()
  })

  // Add to context subscriptions
  context.subscriptions.push(groupCommandProvider)

  vscode.window.createTreeView('favorites', {
    treeDataProvider: favoritesProvider,
    showCollapseAll: true,
    dragAndDropController: favoritesProvider,
  })
  const tree = vscode.window.createTreeView('favorites-full-view', {
    treeDataProvider: favoritesProvider,
    showCollapseAll: true,
    dragAndDropController: favoritesProvider,
  })

  // Set initial group message
  configMgr.get('currentGroup').then((currentGroup) => {
    tree.message = `Current Group: ${currentGroup || 'Default'}`
  })

  vscode.workspace.onDidChangeConfiguration(
    () => {
      configMgr.get('currentGroup').then((currentGroup) => {
        tree.message = `Current Group: ${currentGroup || 'Default'}`
        favoritesProvider.refresh()
      })
    },
    undefined,
    context.subscriptions,
  )

  // Listen for file rename events to update favorites
  vscode.workspace.onDidRenameFiles(
    async (event) => {
      const scoped = await getScopedResources()
      const hasWorkspace = !!(vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0)
      let wsUpdated = false
      let globalUpdated = false

      const updateList = (list: Array<any>, setUpdated: () => void) => {
        return list.map((resource) => {
          if (typeof resource === 'string') {
            for (const rename of event.files) {
              if (isSameResource(resource, rename.oldUri.fsPath)) {
                setUpdated()
                return toRelativePath(rename.newUri)
              }
            }
            return resource
          }

          for (const rename of event.files) {
            if (isSameResource(resource.filePath, rename.oldUri.fsPath)) {
              setUpdated()
              return { filePath: toRelativePath(rename.newUri), group: resource.group }
            }
          }
          return { filePath: resource.filePath, group: resource.group }
        })
      }

      const updatedWs = updateList(scoped.workspace, () => {
        wsUpdated = true
      })
      const updatedGlobal = updateList(scoped.global, () => {
        globalUpdated = true
      })

      // Check if any renamed file is inside a favorite folder
      let folderUpdated = false
      for (const resource of scoped.merged) {
        if (typeof resource === 'object' && resource.filePath) {
          const folderPath = path.normalize(resolveResourcePath(resource.filePath))
          const isWin = process.platform === 'win32' || /^[A-Za-z]:/.test(folderPath)

          for (const rename of event.files) {
            const oldPath = path.normalize(rename.oldUri.fsPath)
            const prefix = folderPath.endsWith(path.sep) ? folderPath : folderPath + path.sep
            const matches = isWin
              ? oldPath.toLowerCase().startsWith(prefix.toLowerCase())
              : oldPath.startsWith(prefix)

            if (matches) {
              folderUpdated = true
              break
            }
          }

          if (folderUpdated) {
            break
          }
        }
      }

      if (wsUpdated && hasWorkspace) {
        await configMgr.save('resources', updatedWs, vscode.ConfigurationTarget.Workspace)
      }
      if (globalUpdated) {
        await configMgr.save('resources', updatedGlobal, vscode.ConfigurationTarget.Global)
      }

      if (wsUpdated || globalUpdated || folderUpdated) {
        favoritesProvider.refresh()
      }
    },
    undefined,
    context.subscriptions,
  )

  context.subscriptions.push(addToFavorites())
  context.subscriptions.push(addToFavoritesGroup())
  context.subscriptions.push(deleteFavorite())
  context.subscriptions.push(toggleFavorite())
  context.subscriptions.push(toggleFolderOfActiveFile())
  context.subscriptions.push(revealInOS_mac())
  context.subscriptions.push(revealInOS_windows())
  context.subscriptions.push(revealInOS_other())
  context.subscriptions.push(revealInSideBar())
  context.subscriptions.push(openToSide())
  context.subscriptions.push(open(favoritesProvider))
  context.subscriptions.push(moveUp(favoritesProvider))
  context.subscriptions.push(moveDown(favoritesProvider))
  context.subscriptions.push(moveToTop(favoritesProvider))
  context.subscriptions.push(moveToBottom(favoritesProvider))
  context.subscriptions.push(refresh(favoritesProvider))
  context.subscriptions.push(toggleSort(favoritesProvider))
  context.subscriptions.push(changeGroup(favoritesProvider))
  context.subscriptions.push(addNewGroup(favoritesProvider))
}

// this method is called when your extension is deactivated
export function deactivate() {}
