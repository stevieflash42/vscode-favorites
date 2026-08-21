import * as vscode from 'vscode'
import * as path from 'path'
import * as os from 'os'

import {
  getCurrentResources,
  getScopedResources,
  isPathInWorkspace,
  isMultiRoots,
  pathResolve,
  resolveResourcePath,
  getResourceUri,
  toRelativePath,
  isSameResource,
  isUriString,
} from '../helper/util'
import configMgr from '../helper/configMgr'
import { DEFAULT_GROUP, FileStat } from '../enum'
import { Item, ItemInSettingsJson, ScopeTarget } from '../model'

export class FavoritesProvider
  implements vscode.TreeDataProvider<Resource>, vscode.TreeDragAndDropController<Resource>
{
  private _onDidChangeTreeData = new vscode.EventEmitter<Resource | void>()
  readonly onDidChangeTreeData: vscode.Event<Resource | void> = this._onDidChangeTreeData.event

  // Use for detecting doubleclick
  public lastOpened: { uri: vscode.Uri; date: Date } | undefined

  // Drag and drop mime types
  readonly dragMimeTypes = ['resource']
  readonly dropMimeTypes = ['resource', 'application/vnd.code.tree.uri', 'text/uri-list', 'text/plain']

  constructor() {
    // Listen for changes to files.exclude configuration
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('files.exclude')) {
        this.refresh()
      }
    })
  }

  refresh(element?: Resource): void {
    if (element) {
      // Incremental update, only update the specified element
      this._onDidChangeTreeData.fire(element)
    } else {
      // Full update, update the entire tree
      this._onDidChangeTreeData.fire()
    }
  }

  getTreeItem(element: Resource): vscode.TreeItem {
    return element
  }

  getChildren(element?: Resource): Thenable<Resource[]> {
    return (async () => {
      const currentGroup = ((await configMgr.get('currentGroup')) as string) || DEFAULT_GROUP
      const hasWorkspace = !!(vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0)

      if (!element) {
        if (!hasWorkspace) {
          return [new SectionResource('Global', 'global')]
        }
        return [
          new SectionResource('Workspace', 'workspace'),
          new SectionResource('Global', 'global'),
        ]
      }

      if (element instanceof SectionResource || element.contextValue?.startsWith('section.')) {
        const targetScope: ScopeTarget =
          (element as SectionResource).sectionScope || (element.contextValue === 'section.workspace' ? 'workspace' : 'global')
        const scoped = await getScopedResources()
        const targetList = targetScope === 'workspace' ? scoped.workspace : scoped.global
        const sort = this.getConfig<string>('favorites', 'sortOrder') || 'ASC'

        let sortedList = targetList.filter((r) => r.group === currentGroup)
        if (sort !== 'MANUAL') {
          const sortedItems = await this.sortResources(sortedList, sort)
          sortedList = sortedItems.map((r) => ({ filePath: r.filePath, group: r.group, scope: r.scope }))
        }
        const stats = await Promise.all(sortedList.map((r) => this.getResourceStat(r)))
        const valid = stats.filter((i) => i.stat !== FileStat.NEITHER)
        return this.data2Resource(valid, 'resource')
      }


      return this.getChildrenResources({ filePath: element.value, group: currentGroup })
    })()
  }


  private getUriFromPath(filePath: string): vscode.Uri {
    return getResourceUri(filePath)
  }

  private getConfig<T>(section: string, key: string, defaultValue?: T): T | undefined {
    if (defaultValue !== undefined) {
      return vscode.workspace.getConfiguration(section).get<T>(key, defaultValue)
    } else {
      return vscode.workspace.getConfiguration(section).get<T>(key)
    }
  }

  private getChildrenResources(item: ItemInSettingsJson): Thenable<Array<Resource>> {
    const sort = this.getConfig<string>('favorites', 'sortOrder') || 'ASC'

    const uri = this.getUriFromPath(item.filePath)

    // Get files.exclude configuration
    const filesExclude =
      (vscode.workspace.getConfiguration('files').get('exclude') as Record<
        string,
        boolean | { when: string }
      >) || {}

    return vscode.workspace.fs
      .readDirectory(uri)
      .then((entries) => {
        // Filter out files excluded by files.exclude
        const filteredEntries = entries.filter(([name, type]) => {
          const entryPath = path.join(uri.fsPath, name)
          // Check if the file is excluded
          for (const [pattern, excludeConfig] of Object.entries(filesExclude)) {
            let shouldExclude = false

            if (typeof excludeConfig === 'boolean') {
              shouldExclude = excludeConfig
            } else if (typeof excludeConfig === 'object' && excludeConfig.when) {
              // Handle when clause
              const whenClause = excludeConfig.when
              // Simple implementation for $(basename) variable
              const basename = path.basename(entryPath, path.extname(entryPath))
              const extension = path.extname(entryPath)
              const resolvedWhenClause = whenClause.replace('$(basename)', basename)

              // For when clause, we need to check if the referenced file exists
              // e.g., "when": "$(basename).ts" means check if basename.ts exists
              const whenFilePath = path.join(path.dirname(entryPath), resolvedWhenClause)

              // Check if the referenced file exists
              try {
                const fs = require('fs')
                shouldExclude = fs.existsSync(whenFilePath)
              } catch (e) {
                shouldExclude = false
              }
            }

            if (shouldExclude && this.matchesPattern(entryPath, pattern)) {
              return false
            }
          }
          return true
        })
        const resources = filteredEntries.map((e) => {
          const entryUri = vscode.Uri.joinPath(uri, e[0])
          // Determine if the original item was a relative path
          const isOriginalRelative =
            !path.isAbsolute(item.filePath) && !isUriString(item.filePath)

          let entryPath: string
          if (
            isOriginalRelative &&
            vscode.workspace.workspaceFolders &&
            vscode.workspace.workspaceFolders.length > 0
          ) {
            // Use relative path based on the original item's path
            if (item.filePath === '') {
              // Root of workspace
              entryPath = e[0]
            } else {
              // Relative to the original item
              entryPath = path.join(item.filePath, e[0]).replace(/\\/g, '/')
            }
          } else {
            // Use absolute path
            entryPath = entryUri.fsPath
          }
          return { filePath: entryPath, group: '' }
        })
        return this.sortResources(resources, sort === 'MANUAL' ? 'ASC' : sort)
      })
      .then((items) => {
        // For resource children, we don't need to handle duplicates as they're in different directories
        return this.data2Resource(items, 'resourceChild')
      })
      .then(
        (result) => {
          return result
        },
        (error) => {
          return []
        },
      )
  }

  private matchesPattern(filePath: string, pattern: string): boolean {
    // Convert Windows path separators to forward slashes
    const normalizedFilePath = filePath.replace(/\\/g, '/')

    // Convert pattern to regex
    let regexPattern = pattern.replace(/\./g, '\\.').replace(/\*/g, '.*').replace(/\?/g, '.')

    // Handle ** patterns
    regexPattern = regexPattern.replace(/\*\*\//g, '(.*/)?')
    regexPattern = regexPattern.replace(/\*\*/g, '.*')

    // For patterns that don't start with /, make them match anywhere in the path
    if (!pattern.startsWith('/')) {
      regexPattern = regexPattern.replace(/^\^/, '')
      regexPattern = '.*' + regexPattern
    }

    // Add end anchor if it doesn't have one
    if (!regexPattern.endsWith('$')) {
      regexPattern = regexPattern + '$'
    }

    const regex = new RegExp(regexPattern)
    return regex.test(normalizedFilePath)
  }

  private async getSortedFavoriteResources(): Promise<Array<ItemInSettingsJson>> {
    const resources = await getCurrentResources()
    const sort = this.getConfig<string>('favorites', 'sortOrder') || 'ASC'

    if (sort === 'MANUAL') {
      return resources
    }

    const workspaceResources = resources.filter((r) => r.scope === 'workspace')
    const globalResources = resources.filter((r) => r.scope !== 'workspace')

    const sortedWorkspace = await this.sortResources(workspaceResources, sort)
    const sortedGlobal = await this.sortResources(globalResources, sort)

    return [
      ...sortedWorkspace.map((r) => ({ filePath: r.filePath, group: r.group, scope: r.scope })),
      ...sortedGlobal.map((r) => ({ filePath: r.filePath, group: r.group, scope: r.scope })),
    ]
  }

  private compareByFileType(a: Item, b: Item): number {
    const aStat = a.stat
    const bStat = b.stat

    if (aStat === FileStat.DIRECTORY && bStat === FileStat.FILE) {
      return -1
    }
    if (aStat === FileStat.FILE && bStat === FileStat.DIRECTORY) {
      return 1
    }

    if (aStat === FileStat.DIRECTORY && bStat === FileStat.DIRECTORY) {
      const aName = path.basename(a.filePath).toLowerCase()
      const bName = path.basename(b.filePath).toLowerCase()
      return aName.localeCompare(bName)
    }

    const aExt = path.extname(a.filePath).toLowerCase()
    const bExt = path.extname(b.filePath).toLowerCase()

    if (aExt !== bExt) {
      return aExt.localeCompare(bExt)
    }

    const aName = path.basename(a.filePath).toLowerCase()
    const bName = path.basename(b.filePath).toLowerCase()
    return aName.localeCompare(bName)
  }

  private compareByName(a: Item, b: Item, isAsc: boolean): number {
    const aName = path.basename(a.filePath).toLowerCase()
    const bName = path.basename(b.filePath).toLowerCase()
    const aStat = a.stat
    const bStat = b.stat

    if (aStat === FileStat.DIRECTORY && bStat === FileStat.FILE) {
      return -1
    }
    if (aStat === FileStat.FILE && bStat === FileStat.DIRECTORY) {
      return 1
    }

    if (aName < bName) {
      return isAsc ? -1 : 1
    }
    return aName === bName ? 0 : isAsc ? 1 : -1
  }

  private sortResources(resources: Array<ItemInSettingsJson>, sort: string): Thenable<Array<Item>> {
    return Promise.all(resources.map((r) => this.getResourceStat(r))).then((resourceStats) => {
      if (sort === 'FILETYPE') {
        resourceStats.sort((a, b) => this.compareByFileType(a, b))
      } else {
        const isAsc = sort === 'ASC'
        resourceStats.sort((a, b) => this.compareByName(a, b, isAsc))
      }
      return resourceStats
    })
  }

  private checkExternalFile(uri: vscode.Uri, item: ItemInSettingsJson): Item {
    try {
      const fs = require('fs')
      const fsPath = uri.fsPath
      if (fs.existsSync(fsPath)) {
        const stats = fs.statSync(fsPath)
        if (stats.isFile()) {
          return {
            filePath: item.filePath,
            stat: FileStat.FILE,
            uri,
            group: item.group,
            scope: item.scope,
          }
        }
        if (stats.isDirectory()) {
          return {
            filePath: item.filePath,
            stat: FileStat.DIRECTORY,
            uri,
            group: item.group,
            scope: item.scope,
          }
        }
      }
    } catch (e) {
      // Ignore errors
    }
    return {
      filePath: item.filePath,
      stat: FileStat.NEITHER,
      group: item.group,
      scope: item.scope,
    }
  }

  private getResourceStat(item: ItemInSettingsJson): Thenable<Item> {
    return new Promise((resolve) => {
      const uri = getResourceUri(item.filePath)

      vscode.workspace.fs.stat(uri).then(
        (fileStat) => {
          // FileType is a bitmask — use & not === so symlinks (e.g. FileType.SymbolicLink | FileType.Directory)
          // are matched correctly. See https://code.visualstudio.com/api/references/vscode-api#FileType
          if (fileStat.type & vscode.FileType.File) {
            return resolve({
              filePath: item.filePath,
              stat: FileStat.FILE,
              uri,
              group: item.group,
              scope: item.scope,
            })
          }
          if (fileStat.type & vscode.FileType.Directory) {
            return resolve({
              filePath: item.filePath,
              stat: FileStat.DIRECTORY,
              uri,
              group: item.group,
              scope: item.scope,
            })
          }

          return resolve({
            filePath: item.filePath,
            stat: FileStat.NEITHER,
            uri,
            group: item.group,
            scope: item.scope,
          })
        },
        (error) => {
          // For external files, try to check if they exist using Node.js fs
          return resolve(this.checkExternalFile(uri, item))
        },
      )
    })
  }

  private createResource(item: Item, contextValue: string, fileNameCounts?: Map<string, number>): Resource {
    const uri = item.uri || getResourceUri(item.filePath)
    const isDirectory = item.stat === FileStat.DIRECTORY
    const collapsibleState = isDirectory
      ? vscode.TreeItemCollapsibleState.Collapsed
      : vscode.TreeItemCollapsibleState.None

    let finalContextValue = contextValue
    if (item.uri) {
      finalContextValue = 'uri.' + contextValue
    }
    if (isDirectory) {
      finalContextValue += '.dir'
    }

    const command = isDirectory
      ? undefined
      : {
          command: 'favorites.open',
          title: '',
          arguments: [uri],
        }

    // Generate label: only show file name
    const normalizedPath = item.filePath.replace(/\\/g, '/')
    const label = path.posix.basename(normalizedPath)

    return new Resource(label, collapsibleState, item.filePath, finalContextValue, command, uri, item.scope)
  }

  private data2Resource(data: Array<Item>, contextValue: string): Array<Resource> {
    // contextValue set on Resource gets a 'uri.' prefix if the favorite is specified as a uri,
    //   and a '.dir' suffix if it represents a directory rather than a file.
    // The when-clauses on our contributions to the 'view/item/context' menu use these modifiers
    //   to be smarter about which commands to offer.
    return data.map((item) => this.createResource(item, contextValue))
  }


  handleDrag(
    source: readonly Resource[],
    dataTransfer: vscode.DataTransfer,
    token: vscode.CancellationToken,
  ): void {
    dataTransfer.set(
      'resource',
      new vscode.DataTransferItem(JSON.stringify(source.map((item) => item.value))),
    )
  }

  async handleDrop(
    target: Resource | undefined,
    source: vscode.DataTransfer,
    token: vscode.CancellationToken,
  ): Promise<void> {
    try {
      let sourcePaths: string[] = []

      // Check if dragging from within favorites (internal drag)
      const resourceData = source.get('resource')
      if (resourceData) {
        sourcePaths = JSON.parse(await resourceData.asString()) as string[]
      }
      // Check if dragging from editor tab or explorer (external drag)
      else {
        const uriData = source.get('application/vnd.code.tree.uri')
        if (uriData) {
          const uriString = await uriData.asString()
          const uri = vscode.Uri.parse(uriString)
          sourcePaths = [toRelativePath(uri)]
        } else {
          // Try other common URI formats
          const textData = source.get('text/uri-list')
          if (textData) {
            const text = await textData.asString()
            const uris = text.split('\n').filter((line) => line.trim())
            sourcePaths = uris.map((uriStr) => toRelativePath(vscode.Uri.parse(uriStr)))
          }
        }
      }

      if (!sourcePaths.length) {
        return
      }

      const scoped = await getScopedResources()
      const currentGroup = ((await configMgr.get('currentGroup')) as string) || DEFAULT_GROUP

      // Filter each partition to currentGroup vs other groups
      const wsCurrent = scoped.workspace.filter((r) => r.group === currentGroup)
      const wsOther = scoped.workspace.filter((r) => r.group !== currentGroup)
      const globalCurrent = scoped.global.filter((r) => r.group === currentGroup)
      const globalOther = scoped.global.filter((r) => r.group !== currentGroup)

      // Remove sourcePaths from both partitions
      const cleanWsCurrent = wsCurrent.filter((r) => !sourcePaths.some((sp) => isSameResource(sp, r.filePath)))
      const cleanGlobalCurrent = globalCurrent.filter((r) => !sourcePaths.some((sp) => isSameResource(sp, r.filePath)))

      // Determine target partition
      let targetScope: ScopeTarget = 'workspace'
      let isTargetSection = false
      if (target) {
        if (target instanceof SectionResource || target.contextValue?.startsWith('section.')) {
          targetScope = (target as SectionResource).sectionScope || (target.contextValue === 'section.workspace' ? 'workspace' : 'global')
          isTargetSection = true
        } else {
          targetScope = target.scope || (isPathInWorkspace(target.value) ? 'workspace' : 'global')
        }
      } else if (!vscode.workspace.workspaceFolders || vscode.workspace.workspaceFolders.length === 0) {
        targetScope = 'global'
      } else {
        targetScope = isPathInWorkspace(sourcePaths[0]) ? 'workspace' : 'global'
      }

      const newSourceItems: Array<ItemInSettingsJson> = sourcePaths.map((filePath) => ({
        filePath,
        group: currentGroup,
        scope: targetScope,
      }))

      let newWs: Array<ItemInSettingsJson> = cleanWsCurrent
      let newGlobal: Array<ItemInSettingsJson> = cleanGlobalCurrent

      if (targetScope === 'workspace') {
        let insertIndex = cleanWsCurrent.length
        if (target && !isTargetSection) {
          const idx = cleanWsCurrent.findIndex((r) => isSameResource(r.filePath, target.value))
          if (idx !== -1) {
            insertIndex = idx
          }
        }
        newWs = [
          ...cleanWsCurrent.slice(0, insertIndex),
          ...newSourceItems,
          ...cleanWsCurrent.slice(insertIndex),
        ]
      } else {
        let insertIndex = cleanGlobalCurrent.length
        if (target && !isTargetSection) {
          const idx = cleanGlobalCurrent.findIndex((r) => isSameResource(r.filePath, target.value))
          if (idx !== -1) {
            insertIndex = idx
          }
        }
        newGlobal = [
          ...cleanGlobalCurrent.slice(0, insertIndex),
          ...newSourceItems,
          ...cleanGlobalCurrent.slice(insertIndex),
        ]
      }

      const finalWs = [...newWs, ...wsOther].map((r) => ({ filePath: r.filePath, group: r.group }))
      const finalGlobal = [...newGlobal, ...globalOther].map((r) => ({ filePath: r.filePath, group: r.group }))

      if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
        await configMgr.save('resources', finalWs, vscode.ConfigurationTarget.Workspace)
      }
      await configMgr.save('resources', finalGlobal, vscode.ConfigurationTarget.Global)
      await configMgr.save('sortOrder', 'MANUAL')

      // Refresh the tree view
      this.refresh()
    } catch (error) {
      console.error('Error handling drop:', error)
    }
  }
}

export class Resource extends vscode.TreeItem {
  public resourceUri: vscode.Uri
  public scope?: ScopeTarget

  constructor(
    public label: string,
    public collapsibleState: vscode.TreeItemCollapsibleState,
    public value: string,
    public contextValue: string,
    public command?: vscode.Command,
    public uri?: vscode.Uri,
    scope?: ScopeTarget,
  ) {
    super(label, collapsibleState)

    this.resourceUri = uri ? uri : getResourceUri(value)
    this.tooltip = value
    this.scope = scope
  }
}

export class SectionResource extends Resource {
  constructor(
    public label: string,
    public sectionScope: ScopeTarget,
  ) {
    super(
      label,
      vscode.TreeItemCollapsibleState.Expanded,
      `section:${sectionScope}`,
      `section.${sectionScope}`,
      undefined,
      undefined,
      sectionScope,
    )
    this.iconPath = new vscode.ThemeIcon(sectionScope === 'workspace' ? 'root-folder' : 'globe')
    this.tooltip = `${label} Favorites`
  }
}

