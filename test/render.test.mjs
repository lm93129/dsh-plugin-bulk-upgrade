/**
 * dsh-plugin-bulk-upgrade 的逻辑自测：在 Node 里用一套最小的 React 桩跑通
 * 「注册 → 并发逐行检查 → 渲染 → 一键全部更新 → 逐行结果」，不依赖浏览器。
 *
 * 运行：ELECTRON_RUN_AS_NODE=1 "<electron>" test/render.test.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const source = fs.readFileSync(path.join(here, '..', 'lib', 'client.js'), 'utf8')

/** 收集 __ModuleLoader__.load 注册的模块。 */
const modules = []
new Function('window', source)({ __ModuleLoader__: { load: (mod) => { modules.push(mod) } } })
if (modules.length !== 1) throw new Error('期望注册 1 个模块，实际 ' + modules.length)
const definition = modules[0]
if (definition.id !== 'dsh-plugin-bulk-upgrade') throw new Error('模块 id 不对：' + definition.id)

/** 两个依赖数组是否相同。 */
function sameDeps(a, b) {
  if (a === undefined || b === undefined) return false
  if (a.length !== b.length) return false
  return a.every((item, index) => Object.is(item, b[index]))
}

/** 一套够用的 React 桩：按调用顺序存放 hooks，setState 只标脏，由外部循环重渲染。 */
function createReact() {
  const state = { hooks: [], cursor: 0, dirty: false, pendingEffects: [] }
  const React = {
    createElement(type, props, ...children) {
      return { type, props: props || {}, children: children.flat(Infinity) }
    },
    useState(initial) {
      const index = state.cursor++
      if (state.hooks[index] === undefined) {
        state.hooks[index] = { value: typeof initial === 'function' ? initial() : initial }
      }
      const slot = state.hooks[index]
      const set = (next) => {
        const value = typeof next === 'function' ? next(slot.value) : next
        if (Object.is(value, slot.value)) return
        slot.value = value
        state.dirty = true
      }
      return [slot.value, set]
    },
    useRef(initial) {
      const index = state.cursor++
      if (state.hooks[index] === undefined) state.hooks[index] = { value: { current: initial } }
      return state.hooks[index].value
    },
    useCallback(fn, deps) {
      const index = state.cursor++
      const prev = state.hooks[index]
      if (prev !== undefined && sameDeps(prev.deps, deps)) return prev.fn
      state.hooks[index] = { fn, deps }
      return fn
    },
    useEffect(fn, deps) {
      const index = state.cursor++
      const prev = state.hooks[index]
      if (prev !== undefined && sameDeps(prev.deps, deps)) return
      state.hooks[index] = { deps }
      state.pendingEffects.push(fn)
    },
  }
  return { React, state }
}

/** 在树里按文字找按钮。 */
function findButton(node, needle) {
  if (!node || typeof node !== 'object') return undefined
  if (node.type === 'button') {
    const text = node.children.filter(child => typeof child === 'string').join('')
    if (text.includes(needle)) return node
  }
  for (const child of node.children || []) {
    const found = findButton(child, needle)
    if (found !== undefined) return found
  }
  return undefined
}

/** 把整棵树里的字符串收起来，方便断言。 */
function texts(node, out = []) {
  if (node === null || node === undefined) return out
  if (typeof node === 'string') { out.push(node); return out }
  if (typeof node !== 'object') return out
  for (const child of node.children || []) texts(child, out)
  return out
}

/**
 * 跑一个场景：注册插件、渲染、等异步落定、按需点击按钮，再等落定。
 * @param {{bundles: any[], versions: Record<string, any>, update?: (name: string, to: string, options: any) => any}} fake - 假的宿主答复。
 * @param {{clickUpdateAll?: boolean, autoCheck?: boolean}} plan - 渲染后要不要点「检查更新」（默认点）与「全部更新」。
 */
async function run(fake, plan = {}) {
  const calls = { listBundles: 0, listVersions: [], updateBundle: [], inFlight: 0, maxInFlight: 0 }
  const manager = {
    async listBundles() {
      calls.listBundles += 1
      // 批量更新结束后还会再读一次列表做复核，那里看到的是更新后的状态。
      const value = calls.listBundles === 1 || fake.bundlesAfter === undefined ? fake.bundles : fake.bundlesAfter
      return { ok: true, value }
    },
    async listVersions(name) {
      calls.listVersions.push(name)
      calls.inFlight += 1
      calls.maxInFlight = Math.max(calls.maxInFlight, calls.inFlight)
      if (fake.delayMs !== undefined) await new Promise(resolve => setTimeout(resolve, fake.delayMs))
      calls.inFlight -= 1
      const value = fake.versions[name]
      return value === undefined
        ? { ok: false, error: { code: 'network', message: 'ENOTFOUND' } }
        : { ok: true, value }
    },
    async updateBundle(name, to, options) {
      calls.updateBundle.push({ name, to, options })
      return fake.update(name, to, options)
    },
  }

  const { React, state } = createReact()
  const plugin = definition.factory((name) => {
    if (name === 'react') return React
    throw new Error('未预期的依赖：' + name)
  })

  let registration
  const ctx = {
    effect(fn) { return fn() },
    locale: {
      register() { return () => {} },
      bind: () => (key) => key,
    },
    remote: { pluginManager: manager },
    slots: {
      inject(slotName, callback) { return callback() },
      register(options, Component) {
        registration = { slotName: options.name, options, Component }
        return () => {}
      },
    },
  }
  plugin.apply(ctx)
  if (registration === undefined) throw new Error('没有注册任何槽位')
  if (registration.options.id !== 'bulk-update') throw new Error('槽位 id 不对：' + registration.options.id)

  const props = {
    getManager: () => manager,
    locale: { resolveText: (text) => (typeof text === 'string' ? text : (text && text.zh) || '') },
  }

  let tree = null
  const render = () => {
    state.cursor = 0
    state.pendingEffects = []
    tree = registration.Component(props)
    const effects = state.pendingEffects
    state.pendingEffects = []
    for (const effect of effects) effect()
  }

  const settle = async (ticks = 60) => {
    for (let tick = 0; tick < ticks; tick++) {
      await new Promise(resolve => setTimeout(resolve, 1))
      if (state.dirty) {
        state.dirty = false
        render()
        tick = 0
      }
    }
  }

  render()
  await settle()

  if (plan.autoCheck !== false) {
    const check = findButton(tree, '检查更新')
    if (check === undefined) throw new Error('没找到「检查更新」按钮')
    if (check.props.disabled === true) throw new Error('「检查更新」按钮是禁用的')
    check.props.onClick()
    await settle()
  }

  if (plan.clickUpdateAll === true) {
    const button = findButton(tree, '全部更新')
    if (button === undefined) throw new Error('没找到「全部更新」按钮')
    if (button.props.disabled === true) throw new Error('「全部更新」按钮是禁用的')
    button.props.onClick()
    await settle()
  }

  return { tree, calls, texts: texts(tree) }
}

/** 造一条版本列表答复。 */
function listed(installed, versions, registry = null) {
  return { status: 'listed', installed, registry, attempts: [], versions, omitted: 0 }
}

/** 造一条可安装的版本。 */
function version(name, options = {}) {
  return { version: name, tags: [], prerelease: false, bundle: true, ...options }
}

let failures = 0
function check(label, condition, detail) {
  if (condition) { console.log('  ok   ' + label); return }
  failures += 1
  console.log('  FAIL ' + label + (detail === undefined ? '' : ' -> ' + JSON.stringify(detail)))
}

/** 某个状态文字出现了几次。 */
function countOf(lines, text) {
  return lines.filter(line => line === text).length
}

console.log('场景 1：逐行列出检查结果（可更新 / 已是最新 / 装不了 / 非注册表包）')
{
  const { calls, texts: lines } = await run({
    bundles: [
      { name: 'alpha', installed: true, update: 'registry', version: '1.0.0', meta: { title: '阿尔法' } },
      { name: 'beta', installed: true, update: 'registry', version: '2.0.0' },
      { name: 'gamma', installed: true, update: 'registry', version: '3.0.0' },
      { name: 'delta', installed: true, update: 'git', version: '9.9.9' },
    ],
    versions: {
      alpha: listed('1.0.0', [version('1.2.0'), version('1.1.0')]),
      beta: listed('2.0.0', [version('2.1.0', { prerelease: true })]),
      gamma: listed('3.0.0', []),
    },
    update: () => ({ ok: true, value: { from: '1.0.0', to: '1.2.0', step: 'install', result: { application: 'applied' } } }),
  })
  check('只检查注册表包（不含 git 装的 delta）', calls.listVersions.join(',') === 'alpha,beta,gamma', calls.listVersions)
  check('可更新的一行标「可更新」', countOf(lines, '可更新') === 1, lines)
  check('已是最新的一行标「已是最新」', countOf(lines, '已是最新') === 1, lines)
  check('只有预发布版的标原因', lines.includes('只有预发布版'), lines)
  check('显示目标版本', lines.includes(' → 1.2.0'), lines)
  check('元信息标题生效', lines.includes('阿尔法'), lines)
  check('按钮显示待更新数量', lines.includes('全部更新（1）'), lines)
  check('头部统计三类', lines.some(line => line.includes('可更新 1 · 已是最新 1 · 装不了 1')), lines)
}

console.log('场景 2：全部更新成功')
{
  const { calls, texts: lines } = await run({
    bundles: [
      { name: 'alpha', installed: true, update: 'registry', version: '1.0.0' },
      { name: 'beta', installed: true, update: 'registry', version: '2.0.0' },
    ],
    versions: {
      alpha: listed('1.0.0', [version('1.1.0')]),
      beta: listed('2.0.0', [version('2.1.0')]),
    },
    update: (name, to) => ({ ok: true, value: { from: '0.0.0', to, step: 'install', result: { application: 'applied' } } }),
  }, { clickUpdateAll: true })
  check('两个包都调用了 updateBundle', calls.updateBundle.length === 2, calls.updateBundle.map(call => call.name))
  check('目标版本正确', calls.updateBundle[0].to === '1.1.0' && calls.updateBundle[1].to === '2.1.0', calls.updateBundle)
  check('带上了 requestId', typeof calls.updateBundle[0].options.requestId === 'string' && calls.updateBundle[0].options.requestId.length > 8)
  check('两行都显示已更新', countOf(lines, '已更新') === 2, lines)
  check('汇总 2 个成功', lines.includes('本次完成：成功 2 个，失败 0 个'), lines)
  check('批量后复核又读了一次插件列表', calls.listBundles === 2, calls.listBundles)
  check('全都即时生效时不出重启提醒', !lines.some(line => line.includes('重启 DSH 后才会生效')), lines)
}

console.log('场景 3：一个成功、一个失败（安装失败并回滚）、一个需要重启')
{
  const { texts: lines } = await run({
    bundles: [
      { name: 'alpha', installed: true, update: 'registry', version: '1.0.0' },
      { name: 'beta', installed: true, update: 'registry', version: '2.0.0' },
      { name: 'gamma', installed: true, update: 'registry', version: '3.0.0' },
    ],
    versions: {
      alpha: listed('1.0.0', [version('1.1.0')]),
      beta: listed('2.0.0', [version('2.1.0')]),
      gamma: listed('3.0.0', [version('3.1.0')]),
    },
    update: (name) => {
      if (name === 'alpha') return { ok: true, value: { from: '1.0.0', to: '1.1.0', step: 'install', result: { application: 'restart-required', restartReason: 'no-hmr' } } }
      if (name === 'beta') {
        return {
          ok: true,
          value: {
            from: '2.0.0',
            to: '2.1.0',
            step: 'install',
            result: { application: 'failed', error: { code: 'network', message: 'ENOTFOUND registry' } },
            restore: { application: 'applied' },
          },
        }
      }
      return { ok: true, value: { from: '3.0.0', to: '3.1.0', step: 'install', result: { application: 'applied' } } }
    },
  }, { clickUpdateAll: true })
  check('重启提示', lines.includes('已更新，重启后生效'), lines)
  check('失败行带原因', lines.some(line => line.startsWith('更新失败：网络错误')), lines)
  check('汇总把需重启单列', lines.includes('本次完成：成功 1 个，失败 1 个，需重启 1 个'), lines)
  check('提醒里点名要重启的插件和原因', lines.includes('alpha（本 profile 未启用 HMR）'), lines)
  check('全是 no-hmr 时用整批口径', lines.includes('本 profile 未启用 HMR，本次更新的 1 个插件都要重启 DSH 后生效'), lines)
}

console.log('场景 4：没有从注册表安装的插件')
{
  const { texts: lines } = await run({
    bundles: [{ name: 'delta', installed: true, update: 'git', version: '9.9.9' }],
    versions: {},
    update: () => ({ ok: true, value: {} }),
  })
  check('提示没有注册表插件', lines.includes('没有从注册表安装的插件，这里没有可升级的对象。'), lines)
}

console.log('场景 5：版本检查失败要逐行显示，不能谎报「已是最新」')
{
  const { texts: lines } = await run({
    bundles: [{ name: 'alpha', installed: true, update: 'registry', version: '1.0.0' }],
    versions: {},
    update: () => ({ ok: true, value: {} }),
  })
  check('行内显示检查失败与原因', lines.some(line => line.startsWith('检查失败：网络错误')), lines)
  check('头部统计计入失败', lines.some(line => line.includes('检查失败 1')), lines)
  check('不出现「已是最新」', !lines.includes('已是最新'), lines)
}

console.log('场景 6：部分失败、部分可更新')
{
  const { texts: lines } = await run({
    bundles: [
      { name: 'alpha', installed: true, update: 'registry', version: '1.0.0' },
      { name: 'beta', installed: true, update: 'registry', version: '2.0.0' },
    ],
    versions: { alpha: listed('1.0.0', [version('1.1.0')]) },
    update: () => ({ ok: true, value: { from: '1.0.0', to: '1.1.0', step: 'install', result: { application: 'applied' } } }),
  })
  check('可更新的仍在列表里', countOf(lines, '可更新') === 1, lines)
  check('失败的那行也留着', lines.some(line => line.startsWith('检查失败：')), lines)
  check('统计同时给出两类', lines.some(line => line.includes('可更新 1 · 检查失败 1')), lines)
}

console.log('场景 7：有新版本但当前 DSH 装不了')
{
  const incompatible = { name: 'dsh-genui', version: '0.3.5', runtimeVersion: '0.3.0-rc.1', requirements: { '@deepseek-ai/dsh-session': '<0.3.0-0' } }
  const { texts: lines } = await run({
    bundles: [{ name: 'dsh-genui', installed: true, update: 'registry', version: '0.3.4' }],
    versions: { 'dsh-genui': listed('0.3.4', [version('0.3.5', { incompatible })]) },
    update: () => ({ ok: true, value: {} }),
  })
  check('行内说明为什么装不了', lines.includes('需要更新的 DSH'), lines)
  check('同时显示版本差', lines.includes(' → 0.3.5'), lines)
  check('不谎报「已是最新」', !lines.includes('已是最新'), lines)
  check('统计计入装不了', lines.some(line => line.includes('装不了 1')), lines)
}

console.log('场景 8：既有一个能装的，也有一个装不了的')
{
  const incompatible = { name: 'beta', version: '2.9.0', runtimeVersion: '0.3.0-rc.1', requirements: {} }
  const { texts: lines } = await run({
    bundles: [
      { name: 'alpha', installed: true, update: 'registry', version: '1.0.0' },
      { name: 'beta', installed: true, update: 'registry', version: '2.0.0' },
    ],
    versions: {
      alpha: listed('1.0.0', [version('1.1.0')]),
      beta: listed('2.0.0', [version('2.9.0', { incompatible })]),
    },
    update: () => ({ ok: true, value: { from: '1.0.0', to: '1.1.0', step: 'install', result: { application: 'applied' } } }),
  })
  check('可安装的进主列表', lines.includes('全部更新（1）'), lines)
  check('装不了的同屏说明', lines.includes('需要更新的 DSH'), lines)
  check('统计两类都给', lines.some(line => line.includes('可更新 1 · 装不了 1')), lines)
}

console.log('场景 9：本插件排在列表最后，最后检查')
{
  const { calls, texts: lines } = await run({
    bundles: [
      { name: 'alpha', installed: true, update: 'registry', version: '1.0.0' },
      { name: 'dsh-plugin-bulk-upgrade', installed: true, update: 'registry', version: '0.1.2' },
      { name: 'beta', installed: true, update: 'registry', version: '2.0.0' },
    ],
    versions: {
      alpha: listed('1.0.0', [version('1.1.0')]),
      beta: listed('2.0.0', []),
      'dsh-plugin-bulk-upgrade': listed('0.1.2', []),
    },
    update: () => ({ ok: true, value: { from: '1.0.0', to: '1.1.0', step: 'install', result: { application: 'applied' } } }),
  })
  check('自己的包最后检查', calls.listVersions[calls.listVersions.length - 1] === 'dsh-plugin-bulk-upgrade', calls.listVersions)
  check('自己的包仍在列表里', lines.includes('dsh-plugin-bulk-upgrade'), lines)
  check('自己排在 beta 之后', lines.lastIndexOf('dsh-plugin-bulk-upgrade') > lines.lastIndexOf('beta'), lines)
}

console.log('场景 10：版本检查并发进行，并发上限 4')
{
  const names = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8']
  const versions = {}
  for (const name of names) versions[name] = listed('1.0.0', [])
  const { calls } = await run({
    bundles: names.map(name => ({ name, installed: true, update: 'registry', version: '1.0.0' })),
    versions,
    update: () => ({ ok: true, value: {} }),
    delayMs: 5,
  })
  check('并发上限是 4', calls.maxInFlight === 4, calls.maxInFlight)
  check('每个包都查了一次', calls.listVersions.length === 8, calls.listVersions)
}

console.log('场景 11：进页面不自动检查，点按钮才开始')
{
  const { calls, texts: lines } = await run({
    bundles: [{ name: 'alpha', installed: true, update: 'registry', version: '1.0.0' }],
    versions: { alpha: listed('1.0.0', [version('1.1.0')]) },
    update: () => ({ ok: true, value: {} }),
  }, { autoCheck: false })
  check('没有读取插件列表', calls.listBundles === 0, calls.listBundles)
  check('没有检查任何版本', calls.listVersions.length === 0, calls.listVersions)
  check('提示先点检查更新', lines.some(line => line.includes('还没有检查')), lines)
  check('按钮文案是检查更新', lines.includes('检查更新'), lines)
  check('没有列表行', !lines.includes('已是最新') && !lines.includes('可更新'), lines)
}

console.log('场景 12：重启原因不止「没启用 HMR」时逐条说明')
{
  const { texts: lines } = await run({
    bundles: [
      { name: 'alpha', installed: true, update: 'registry', version: '1.0.0' },
      { name: 'beta', installed: true, update: 'registry', version: '2.0.0' },
    ],
    versions: {
      alpha: listed('1.0.0', [version('1.1.0')]),
      beta: listed('2.0.0', [version('2.1.0')]),
    },
    update: (name) => ({
      ok: true,
      value: {
        from: '0.0.0',
        to: '0.0.1',
        step: 'install',
        result: { application: 'restart-required', restartReason: name === 'alpha' ? 'host-module' : 'unmanaged-plugin' },
      },
    }),
  }, { clickUpdateAll: true })
  check('整批口径的重启提醒', lines.includes('2 个插件已更新，重启 DSH 后才会生效'), lines)
  check('逐个点名宿主模块', lines.some(line => line.includes('alpha（改到了 DSH 宿主模块）')), lines)
  check('逐个点名列表外的插件', lines.some(line => line.includes('beta（插件跑在插件列表之外）')), lines)
  check('汇总单列需重启两个', lines.includes('本次完成：成功 0 个，失败 0 个，需重启 2 个'), lines)
}

console.log('场景 13：更新完复核，发现插件装上了却没运行')
{
  const before = [{
    name: 'alpha', installed: true, update: 'registry', version: '1.0.0', enabled: true,
    rows: [{ rowId: 'alpha', moduleName: 'alpha', entryId: 'alpha' }], overrides: [],
  }]
  const after = [{
    name: 'alpha', installed: true, update: 'registry', version: '1.1.0', enabled: true,
    rows: [{ rowId: 'alpha', moduleName: 'alpha' }], overrides: [],
    error: { code: 'operation-error', diagnostic: '组合包补丁加载失败' },
  }]
  const { texts: lines } = await run({
    bundles: before,
    bundlesAfter: after,
    versions: { alpha: listed('1.0.0', [version('1.1.0')]) },
    update: () => ({ ok: true, value: { from: '1.0.0', to: '1.1.0', step: 'install', result: { application: 'applied' } } }),
  }, { clickUpdateAll: true })
  check('行内给出未运行及原因', lines.includes('未运行：操作失败：组合包补丁加载失败'), lines)
  check('提醒里统计未运行', lines.includes('1 个插件已装上但没运行起来'), lines)
  check('提醒里点名未运行的插件', lines.includes('alpha（操作失败：组合包补丁加载失败）'), lines)
  check('未运行不算成「已更新」', !lines.includes('已更新'), lines)
}

console.log(failures === 0 ? '\n全部通过' : '\n有 ' + failures + ' 项失败')
process.exit(failures === 0 ? 0 : 1)
