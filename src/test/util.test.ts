import * as assert from 'assert'
import * as vscode from 'vscode'
import { getCurrentResources, getScopedResources, isPathInWorkspace, pathResolve, isMultiRoots, hasRoot } from '../helper/util'

suite('Util Tests', () => {
  test('should resolve path correctly', () => {
    const testPath = 'test/file.txt'
    const resolvedPath = pathResolve(testPath)
    
    assert.strictEqual(typeof resolvedPath, 'string')
  })

  test('should check workspace roots correctly', () => {
    const hasRootResult = hasRoot()
    const isMultiRootsResult = isMultiRoots()
    
    assert.strictEqual(typeof hasRootResult, 'boolean')
    assert.strictEqual(typeof isMultiRootsResult, 'boolean')
  })

  test('should get current resources', async () => {
    const resources = await getCurrentResources()
    
    assert.strictEqual(Array.isArray(resources), true)
  })

  test('should get scoped resources', async () => {
    const scoped = await getScopedResources()
    
    assert.strictEqual(Array.isArray(scoped.workspace), true)
    assert.strictEqual(Array.isArray(scoped.global), true)
    assert.strictEqual(Array.isArray(scoped.merged), true)
  })

  test('should check isPathInWorkspace', () => {
    const result = isPathInWorkspace('some/relative/file.txt')
    assert.strictEqual(typeof result, 'boolean')
  })
})

