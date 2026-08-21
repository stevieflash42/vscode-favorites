import { FileStat } from '../enum'
import { Uri } from 'vscode'

export type ScopeTarget = 'workspace' | 'global'

export interface Item {
  filePath: string
  stat: FileStat
  group: string
  uri?: Uri
  scope?: ScopeTarget
}

export interface ItemInSettingsJson {
  filePath: string
  group: string
  scope?: ScopeTarget
}