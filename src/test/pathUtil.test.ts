import * as assert from 'assert'
import * as vscode from 'vscode'
import * as path from 'path'
import * as os from 'os'
import {
  resolveResourcePath,
  pathResolve,
  isUriString,
  getResourceUri,
  toRelativePath,
  isSameResource,
  expandVariables,
} from '../helper/util'

suite('Path Util Tests', () => {
  test('should expand tilde (~) and userHome correctly', () => {
    const home = os.homedir()

    assert.strictEqual(expandVariables('~'), home)
    assert.strictEqual(expandVariables('${userHome}'), home)

    const forwardSlash = '~/OneDrive/AgentSync/setup-current-user.ps1'
    const expandedForward = expandVariables(forwardSlash)
    assert.strictEqual(expandedForward, path.join(home, 'OneDrive/AgentSync/setup-current-user.ps1'))

    const backSlash = '~\\OneDrive\\AgentSync\\setup-current-user.ps1'
    const expandedBack = expandVariables(backSlash)
    assert.strictEqual(expandedBack, path.join(home, 'OneDrive\\AgentSync\\setup-current-user.ps1'))

    const userHomePath = '${userHome}/OneDrive/AgentSync/setup-current-user.ps1'
    const expandedUserHome = expandVariables(userHomePath)
    assert.strictEqual(expandedUserHome, path.join(home, 'OneDrive/AgentSync/setup-current-user.ps1'))
  })

  test('should resolve tilde paths to absolute home paths', () => {
    const home = os.homedir()
    const resolvedForward = resolveResourcePath('~/OneDrive/AgentSync/setup-current-user.ps1')
    const expected = path.normalize(path.join(home, 'OneDrive', 'AgentSync', 'setup-current-user.ps1'))
    assert.strictEqual(path.normalize(resolvedForward), expected)

    const resolvedBack = resolveResourcePath('~\\OneDrive\\AgentSync\\setup-current-user.ps1')
    assert.strictEqual(path.normalize(resolvedBack), expected)

    // isSameResource should match tilde paths with both slash conventions and absolute paths
    assert.strictEqual(
      isSameResource(
        '~/OneDrive/AgentSync/setup-current-user.ps1',
        '~\\OneDrive\\AgentSync\\setup-current-user.ps1',
      ),
      true,
    )
    assert.strictEqual(
      isSameResource('~/OneDrive/AgentSync/setup-current-user.ps1', expected),
      true,
    )
  })

  test('should resolve absolute paths correctly', () => {
    // Test Windows absolute path
    const windowsPath = 'C:\\Users\\test\\file.txt'
    const resolvedWindowsPath = resolveResourcePath(windowsPath)
    assert.strictEqual(path.normalize(resolvedWindowsPath), path.normalize(windowsPath))

    // Test macOS/Linux absolute path
    const unixPath = '/home/test/file.txt'
    const resolvedUnixPath = resolveResourcePath(unixPath)
    assert.strictEqual(resolvedUnixPath, unixPath)
  })

  test('should resolve relative paths correctly', () => {
    const relativePath = 'src/components/file.ts'
    const resolvedPath = resolveResourcePath(relativePath)
    assert.strictEqual(typeof resolvedPath, 'string')
    assert.strictEqual(path.isAbsolute(resolvedPath), true)

    // Test ./ prefix
    const dotSlashPath = './src/components/file.ts'
    const resolvedDotSlash = resolveResourcePath(dotSlashPath)
    assert.strictEqual(path.normalize(resolvedDotSlash), path.normalize(resolvedPath))
  })

  test('should distinguish URIs from Windows drive paths and tilde paths', () => {
    assert.strictEqual(isUriString('file:///c:/Users/test/file.txt'), true)
    assert.strictEqual(isUriString('vscode-remote://wsl/home/test/file.txt'), true)
    assert.strictEqual(isUriString('untitled:Untitled-1'), true)

    assert.strictEqual(isUriString('C:\\Users\\test\\file.txt'), false)
    assert.strictEqual(isUriString('C:/Users/test/file.txt'), false)
    assert.strictEqual(isUriString('D:\\project'), false)
    assert.strictEqual(isUriString('src/index.ts'), false)
    assert.strictEqual(isUriString('./src/index.ts'), false)
    assert.strictEqual(isUriString('~/OneDrive/file.txt'), false)
    assert.strictEqual(isUriString('~\\OneDrive\\file.txt'), false)
    assert.strictEqual(isUriString('${userHome}/file.txt'), false)
  })

  test('should resolve URI paths correctly', () => {
    const uriPath = 'file:///c:/Users/test/file.txt'
    const resolvedUriPath = resolveResourcePath(uriPath)
    assert.strictEqual(resolvedUriPath, uriPath)
  })

  test('getResourceUri should return correct Uri instances', () => {
    const fileUri = getResourceUri('src/index.ts')
    assert.strictEqual(fileUri.scheme, 'file')
    assert.strictEqual(path.isAbsolute(fileUri.fsPath), true)

    const tildeUri = getResourceUri('~/OneDrive/file.txt')
    assert.strictEqual(tildeUri.scheme, 'file')
    assert.strictEqual(path.isAbsolute(tildeUri.fsPath), true)

    const parsedUri = getResourceUri('vscode-remote://wsl/home/test/file.txt')
    assert.strictEqual(parsedUri.scheme, 'vscode-remote')
  })

  test('isSameResource should compare resources across formats', () => {
    // Relative with forward and backward slashes
    assert.strictEqual(isSameResource('src/index.ts', 'src\\index.ts'), true)
    assert.strictEqual(isSameResource('./src/index.ts', 'src/index.ts'), true)

    // Different files
    assert.strictEqual(isSameResource('src/index.ts', 'src/other.ts'), false)

    // URIs
    assert.strictEqual(
      isSameResource('vscode-remote://wsl/test.ts', 'vscode-remote://wsl/test.ts'),
      true,
    )
    assert.strictEqual(
      isSameResource('vscode-remote://wsl/test.ts', 'vscode-remote://wsl/other.ts'),
      false,
    )
  })

  test('toRelativePath should convert paths to workspace-relative forward slash paths', () => {
    if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
      const rootPath = vscode.workspace.workspaceFolders[0].uri.fsPath
      const fullPath = path.join(rootPath, 'src', 'index.ts')
      const rel = toRelativePath(fullPath)
      assert.strictEqual(rel, 'src/index.ts')

      const uri = vscode.Uri.file(fullPath)
      const relFromUri = toRelativePath(uri)
      assert.strictEqual(relFromUri, 'src/index.ts')
    }
  })

  test('pathResolve should work correctly', () => {
    const testPath = 'test/file.txt'
    const resolvedPath = pathResolve(testPath)
    assert.strictEqual(typeof resolvedPath, 'string')
  })
})
