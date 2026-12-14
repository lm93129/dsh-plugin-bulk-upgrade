/**
 * dsh-plugin-bulk-upgrade — 浏览器端。
 *
 * 向插件页贡献一个「批量更新」标签页：读取 profile 里所有从注册表安装的组合包，
 * 逐个向宿主询问是否有可用的新版本（与插件页自身的刷新使用同一套规则），
 * 检查过程中逐行显示每个插件的检查结果，然后把勾选的插件按顺序一次性全部升级。
 *
 * 用到的宿主能力全部来自插件页自己也在用的 `pluginManager` Remote：
 * `listBundles` / `listVersions` / `updateBundle`。宿主侧不新增任何接口。
 * @module dsh-plugin-bulk-upgrade/client
 */
window.__ModuleLoader__.load({
  id: 'dsh-plugin-bulk-upgrade',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** 文案命名空间。 */
    const NS = 'bulkUpdate'

    /** 本插件自己的包名：列表里排到最后，批量更新时也最后更新它。 */
    const SELF_NAME = 'dsh-plugin-bulk-upgrade'

    /** 版本检查的并发数：每次检查都是一次网络往返，几个并发能把整轮从十几秒压到几秒。 */
    const CHECK_CONCURRENCY = 4

    const zh = {
      tab: '批量更新',
      intro: '检查从注册表安装的插件是否有新版本，勾选后一次性全部升级。',
      check: '检查更新',
      idleHint: '还没有检查。点「检查更新」，看看哪些插件有新版本。',
      reading: '正在读取插件列表…',
      scanning: '正在检查 {current}/{total}：{name}',
      updateAll: '全部更新（{count}）',
      selectAll: '全选',
      noRegistry: '没有从注册表安装的插件，这里没有可升级的对象。',
      reasonIncompatible: '需要更新的 DSH',
      reasonDeprecated: '新版本已弃用',
      reasonNotBundle: '新版本不是组合包',
      reasonPrerelease: '只有预发布版',
      reasonUnknown: '未知原因',
      checkFailed: '读取插件列表失败：{reason}',
      lastChecked: '上次检查 {time}',
      countsReady: '可更新 {n}',
      countsLatest: '已是最新 {n}',
      countsBlocked: '装不了 {n}',
      countsFailed: '检查失败 {n}',
      pending: '等待检查',
      checking: '检查中…',
      latest: '已是最新',
      ready: '可更新',
      running: '更新中…',
      done: '已更新',
      restart: '已更新，重启后生效',
      rowFailed: '检查失败：{reason}',
      updateFailed: '更新失败：{reason}',
      summary: '本次完成：成功 {ok} 个，失败 {fail} 个',
      updateProgress: '正在更新 {current}/{total}：{name}',
      reasonCheck: '目标版本检查未通过',
      reasonInstall: '安装未完成',
      reasonRestore: '安装失败，已恢复原版本',
      reasonOverridden: '已保存，但被更高优先级的层覆盖',
      summaryRestart: '本次完成：成功 {ok} 个，失败 {fail} 个，需重启 {restart} 个',
      restartNotice: '{n} 个插件已更新，重启 DSH 后才会生效',
      restartNoticeNoHmr: '本 profile 未启用 HMR，本次更新的 {n} 个插件都要重启 DSH 后生效',
      inactiveNotice: '{n} 个插件已装上但没运行起来',
      itemWithReason: '{name}（{reason}）',
      inactive: '未运行：{reason}',
      reasonNotRunning: '插件已选中，但它的层被跳过',
      restartReasonNoHmr: '本 profile 未启用 HMR',
      restartReasonHostModule: '改到了 DSH 宿主模块',
      restartReasonPackageMoved: '包解析到了别的目录',
      restartReasonUnmanaged: '插件跑在插件列表之外',
      restartReasonComparison: '无法比对已加载插件与磁盘文件',
      restartReasonUnknown: '原因未知',
    }

    const en = {
      tab: 'Bulk update',
      intro: 'Check every registry-installed plugin for a newer version, then upgrade all selected plugins at once.',
      check: 'Check for updates',
      idleHint: 'Nothing checked yet. Choose "Check for updates" to see which plugins have a newer version.',
      reading: 'Reading the plugin list…',
      scanning: 'Checking {current}/{total}: {name}',
      updateAll: 'Update all ({count})',
      selectAll: 'Select all',
      noRegistry: 'No plugin is installed from a registry, so there is nothing to upgrade here.',
      reasonIncompatible: 'needs a newer DSH',
      reasonDeprecated: 'the new version is deprecated',
      reasonNotBundle: 'the new version declares no bundle',
      reasonPrerelease: 'only a prerelease is newer',
      reasonUnknown: 'unknown reason',
      checkFailed: 'Reading the plugin list failed: {reason}',
      lastChecked: 'Checked {time}',
      countsReady: '{n} updatable',
      countsLatest: '{n} up to date',
      countsBlocked: '{n} blocked',
      countsFailed: '{n} failed',
      pending: 'Waiting',
      checking: 'Checking…',
      latest: 'Up to date',
      ready: 'Updatable',
      running: 'Updating…',
      done: 'Updated',
      restart: 'Updated; takes effect after a restart',
      rowFailed: 'Check failed: {reason}',
      updateFailed: 'Update failed: {reason}',
      summary: 'Finished: {ok} succeeded, {fail} failed',
      updateProgress: 'Updating {current}/{total}: {name}',
      reasonCheck: 'The target version was refused',
      reasonInstall: 'The installation did not finish',
      reasonRestore: 'Installation failed and the previous version was restored',
      reasonOverridden: 'Saved, but a higher-priority layer overrides it',
      summaryRestart: 'Finished: {ok} succeeded, {fail} failed, {restart} need a restart',
      restartNotice: '{n} plugin(s) updated; they take effect after DSH restarts',
      restartNoticeNoHmr: 'This profile runs without HMR: all {n} updated plugin(s) take effect after DSH restarts',
      inactiveNotice: '{n} plugin(s) installed but not running',
      itemWithReason: '{name} ({reason})',
      inactive: 'Not running: {reason}',
      reasonNotRunning: 'The bundle is selected but its layer was skipped',
      restartReasonNoHmr: 'this profile applies changes only at startup',
      restartReasonHostModule: 'the change reaches modules DSH itself loaded',
      restartReasonPackageMoved: 'an installed package now resolves to another directory',
      restartReasonUnmanaged: 'the change reaches a plugin running outside the plugin list',
      restartReasonComparison: 'DSH could not compare loaded plugins with their files',
      restartReasonUnknown: 'unknown reason',
    }

    /** 宿主错误码的中文说法，未列出的直接显示错误码。 */
    const ERROR_TEXT = {
      'already-installed': '该版本已安装',
      'incompatible-version': '与当前 DSH 版本不兼容',
      'unsupported-platform': '当前平台不支持',
      'not-found': '找不到该版本',
      network: '网络错误',
      'build-blocked': '构建脚本被拦下，需要先批准',
      'stop-profile': '需要先停止当前 profile',
      'not-updatable': '不支持直接更新',
      'management-required': '需要在插件页里操作',
      'bundle-in-use': '插件正在使用中',
      'operation-error': '操作失败',
      'unexpected-package': '装到的包与预期不符',
      'not-bundle': '该版本不是组合包',
      'invalid-spec': '安装地址无效',
      'ambiguous-install': '安装目标不明确',
      'stale-approval': '构建批准已过期',
      'not-removable': '不能移除',
      'unknown-plugin': '未知插件',
      'disk-full': '磁盘已满',
      permission: '权限不足',
      integrity: '完整性校验失败',
      'pnpm-missing': '找不到 pnpm',
      timeout: '超时',
    }

    /** 样式：全部使用宿主主题变量，跟随明暗主题。 */
    const CSS = [
      '.dbu-wrap{display:flex;flex-direction:column;gap:14px;padding:2px 0 28px}',
      '.dbu-head{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}',
      '.dbu-intro{margin:0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}',
      '.dbu-actions{display:flex;align-items:center;gap:8px;flex-shrink:0}',
      '.dbu-progress{font-size:12px;color:var(--dsw-alias-label-secondary);max-width:360px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dbu-btn{all:unset;box-sizing:border-box;padding:6px 14px;border-radius:8px;font-size:12px;line-height:1.4;cursor:pointer;',
      'color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);',
      'transition:background .12s ease,opacity .12s ease}',
      '.dbu-btn:hover{background:var(--dsw-alias-bg-layer-1)}',
      '.dbu-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
      // 主按钮：底色是品牌色，文字必须取与底色相反的应用底色。这个主题里品牌色是近白色，
      // 写死 #fff 会变成白底白字。
      '.dbu-btn-primary{background:var(--dsw-alias-brand-primary);border-color:transparent;color:var(--dsw-alias-bg-base)}',
      '.dbu-btn-primary:hover{background:var(--dsw-alias-brand-primary);opacity:.88}',
      // 禁用态不用 opacity：整块变淡会让文字和底色一起糊掉，改成明确的次级配色。
      '.dbu-btn[disabled],.dbu-btn-primary[disabled]{cursor:default;opacity:1;',
      'background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary)}',
      '.dbu-bar{display:flex;align-items:center;gap:10px;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.dbu-check{width:14px;height:14px;margin:0;accent-color:var(--dsw-alias-brand-primary);cursor:pointer;flex-shrink:0}',
      '.dbu-check[disabled]{cursor:default}',
      '.dbu-list{display:flex;flex-direction:column;gap:8px}',
      '.dbu-row{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:10px;',
      'background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1)}',
      '.dbu-row[data-status="checking"]{border-color:var(--dsw-alias-border-l2)}',
      '.dbu-row-main{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}',
      '.dbu-name{font-size:13px;line-height:1.4;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dbu-pkg{font-size:11px;line-height:1.4;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dbu-ver{font-size:12px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap;flex-shrink:0}',
      '.dbu-ver-to{color:var(--dsw-alias-brand-primary)}',
      '.dbu-status{font-size:12px;color:var(--dsw-alias-label-secondary);max-width:38%;overflow:hidden;text-overflow:ellipsis;',
      'white-space:nowrap;text-align:right;flex-shrink:0}',
      '.dbu-status[data-tone="ok"]{color:var(--dsw-alias-state-success-primary)}',
      '.dbu-status[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary)}',
      '.dbu-status[data-tone="error"]{color:var(--dsw-alias-state-error-primary)}',
      '.dbu-status[data-tone="busy"]{color:var(--dsw-alias-label-primary)}',
      '.dbu-hint{font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}',
      '.dbu-hint[data-tone="error"]{color:var(--dsw-alias-state-error-primary)}',
      '.dbu-notice{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:10px;',
      'background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1)}',
      '.dbu-notice-group{display:flex;flex-direction:column;gap:4px}',
      '.dbu-notice-title{font-size:12px;line-height:1.4;color:var(--dsw-alias-state-warn-primary)}',
      '.dbu-notice-items{font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary);word-break:break-word}',
      '.dbu-empty{padding:28px 12px;text-align:center;font-size:13px;color:var(--dsw-alias-label-secondary)}',
    ].join('')

    /**
     * 填入文案占位符。
     * @param {string} template - 带 `{name}` 占位符的模板。
     * @param {Record<string, unknown>} [params] - 占位符的值。
     * @returns {string} 填好的句子。
     */
    function format(template, params) {
      if (!params) return template
      return template.replace(/\{(\w+)\}/g, (whole, key) => (params[key] === undefined ? whole : String(params[key])))
    }

    /**
     * 取一份可用的翻译函数：优先用 locale 服务绑定的，缺失时回落到内置中文。
     * @param {unknown} seat - 槽位传来的 `t`。
     * @returns {(key: string, params?: Record<string, unknown>) => string} 翻译函数。
     */
    function translatorOf(seat) {
      if (typeof seat === 'function') return seat
      return (key, params) => format(zh[key] === undefined ? key : zh[key], params)
    }

    /**
     * 一条版本列表里可以升到的版本：与插件页自身的规则一致——声明组合包、接受当前
     * DSH 版本、未弃用、不是预发布；`versions` 已按新到旧排列，取第一个符合的。
     * @param {any} list - `listVersions` 的答复。
     * @returns {any} 目标版本，或 undefined。
     */
    function pickTarget(list) {
      if (!list || list.status !== 'listed' || !Array.isArray(list.versions)) return undefined
      return list.versions.find(version => version
        && version.bundle
        && version.incompatible === undefined
        && version.deprecated === undefined
        && !version.prerelease)
    }

    /**
     * 注册表确实有更新的版本、但一个都装不上时的原因。
     * @param {any} list - `listVersions` 的答复。
     * @returns {string | undefined} 文案键；没有更新的版本时 undefined。
     */
    function blockedReason(list) {
      if (!list || list.status !== 'listed' || !Array.isArray(list.versions) || list.versions.length === 0) return undefined
      const newest = list.versions[0]
      if (!newest.bundle) return 'reasonNotBundle'
      if (newest.incompatible !== undefined) return 'reasonIncompatible'
      if (newest.deprecated !== undefined) return 'reasonDeprecated'
      if (newest.prerelease) return 'reasonPrerelease'
      return undefined
    }

    /**
     * 把一个宿主错误读成人话。
     * @param {any} error - `ManagementError` 或字符串。
     * @returns {string} 一句话，没有错误时为空串。
     */
    function errorText(error) {
      if (!error) return ''
      if (typeof error === 'string') return error
      const base = ERROR_TEXT[error.code] || error.code || ''
      const detail = error.diagnostic || error.message || ''
      if (!detail || detail === base) return base
      return base ? base + '：' + detail : detail
    }

    /**
     * 是否是「参数个数不对」的调用错误。宿主不同构建对可选参数的处理不一致：有的要求
     * 把可选参数传满，有的把调用者身份算成一个隐藏参数、只接受业务参数。这类错误在
     * 客户端校验阶段就抛出，不会到达宿主，因此换一种参数个数重试是安全的。
     * @param {any} reason - 抛出的错误。
     * @returns {boolean} 是否参数个数错误。
     */
    function isArityError(reason) {
      const message = reason && reason.message ? String(reason.message) : ''
      return message.includes('argument(s)')
    }

    /**
     * 按参数个数从多到少尝试一次 Remote 调用，只有参数个数错误才继续尝试。
     * @param {(...args: any[]) => Promise<any>} invoke - 实际调用。
     * @param {any[][]} variants - 依次尝试的参数列表。
     * @returns {Promise<any>} 宿主答复。
     */
    async function callRemote(invoke, variants) {
      let lastError
      for (const args of variants) {
        try {
          return await invoke(...args)
        } catch (reason) {
          lastError = reason
          if (!isArityError(reason)) throw reason
        }
      }
      throw lastError
    }

    /** 宿主给的 `RestartReason` → 文案键；宿主只可能给这几种。 */
    const RESTART_REASON_KEYS = {
      'no-hmr': 'restartReasonNoHmr',
      'host-module': 'restartReasonHostModule',
      'package-moved': 'restartReasonPackageMoved',
      'unmanaged-plugin': 'restartReasonUnmanaged',
      'module-comparison': 'restartReasonComparison',
    }

    /** 提醒最多保留这么久：DSH 重启后页面会重新加载，更旧的提醒不该再挂着。 */
    const NOTICE_TTL_MS = 15 * 60 * 1000

    /** 提醒在 sessionStorage 里的键。 */
    const NOTICE_KEY = 'dsh-plugin-bulk-upgrade/notice'

    /**
     * 判断一次更新的结果。`restart-required` 的 `restartReason` 要留下来，
     * 提醒时才能说清“为什么要重启”。
     * @param {any} answer - `updateBundle` 的答复。
     * @param {{check: string, install: string, restore: string, overridden: string, unknown: string}} fallback - 兜底说法。
     * @returns {{status: 'done' | 'restart' | 'updateFailed', message: string, restartReason?: string}} 这一行的终态。
     */
    function judge(answer, fallback) {
      if (!answer || answer.ok !== true) {
        return { status: 'updateFailed', message: errorText(answer && answer.error) || fallback.unknown }
      }
      const value = answer.value || {}
      const change = value.result || {}
      const failed = change.application === 'failed' || change.application === 'cancelled'
      if (value.step !== 'install' || failed || value.restore !== undefined) {
        const reason = errorText(change.error)
          || errorText(value.restore && value.restore.error)
          || (value.restore !== undefined ? fallback.restore : value.step === 'check' ? fallback.check : fallback.install)
        return { status: 'updateFailed', message: reason }
      }
      if (change.application === 'restart-required') {
        return { status: 'restart', message: '', restartReason: change.restartReason }
      }
      // `overridden` 是启停单条插件才会拿到的结果；更新这一路正常碰不到，真碰到了也不能算成功。
      if (change.application === 'overridden') return { status: 'updateFailed', message: fallback.overridden }
      return { status: 'done', message: '' }
    }

    /**
     * 重启原因的人话。
     * @param {unknown} reason - 宿主答复里的 `restartReason`。
     * @param {(key: string, params?: Record<string, unknown>) => string} t - 翻译函数。
     * @returns {string} 一句话。
     */
    function restartReasonText(reason, t) {
      const key = RESTART_REASON_KEYS[reason]
      if (key !== undefined) return t(key)
      return typeof reason === 'string' && reason !== '' ? reason : t('restartReasonUnknown')
    }

    /**
     * 从批量结果里挑出要提醒的东西：需重启生效的、装上了但没跑起来的。
     * @param {readonly any[]} results - 本次批量更新逐行的终态。
     * @returns {{at: number, restart: any[], inactive: any[]} | null} 没有要提醒的就返回 null。
     */
    function buildNotice(results) {
      const inactive = results
        .filter(row => row.status === 'inactive')
        .map(row => ({ name: row.name, title: row.title, reason: row.message }))
      // 复核判定“没跑起来”的插件不再同时算成“等重启”，别让同一条出现在两组里。
      const inactiveNames = new Set(inactive.map(item => item.name))
      const restart = results
        .filter(row => row.status === 'restart' && !inactiveNames.has(row.name))
        .map(row => ({ name: row.name, title: row.title, reason: row.restartReason }))
      if (restart.length === 0 && inactive.length === 0) return null
      return { at: Date.now(), restart, inactive }
    }

    /**
     * 提醒的标题：整批都只是“没启用 HMR”时，换成一句更直接的话，不逐行重复原因。
     * @param {any} notice - 提醒。
     * @param {(key: string, params?: Record<string, unknown>) => string} t - 翻译函数。
     * @returns {string} 标题。
     */
    function restartTitle(notice, t) {
      const allNoHmr = notice.restart.length > 0 && notice.restart.every(item => item.reason === 'no-hmr')
      return allNoHmr
        ? t('restartNoticeNoHmr', { n: notice.restart.length })
        : t('restartNotice', { n: notice.restart.length })
    }

    /**
     * 读回上次留下的提醒。拿不到 `sessionStorage`（比如非浏览器环境）时当作没有提醒。
     * @returns {any | null} 提醒，或 null。
     */
    function readNotice() {
      try {
        const raw = window.sessionStorage.getItem(NOTICE_KEY)
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object') return null
        if (!Array.isArray(parsed.restart) || !Array.isArray(parsed.inactive)) return null
        // 页面自己不知道“刚才那台 DSH 有没有重启过”，只能靠时效兜底。
        if (typeof parsed.at !== 'number' || Date.now() - parsed.at > NOTICE_TTL_MS) return null
        return parsed
      } catch {
        return null
      }
    }

    /**
     * 记下提醒，供本插件自己被替换后重新挂载的实例读回——重挂载会把 React 状态清零。
     * @param {any | null} notice - 提醒；null 表示清掉。
     * @returns {void}
     */
    function writeNotice(notice) {
      try {
        if (notice === null) window.sessionStorage.removeItem(NOTICE_KEY)
        else window.sessionStorage.setItem(NOTICE_KEY, JSON.stringify(notice))
      } catch {
        // 存不了就只在当前实例里显示，不影响批量更新本身。
      }
    }

    /**
     * 一个组合包的显示标题：优先用本地化元信息，否则用包名。
     * @param {any} bundle - `listBundles` 的一项。
     * @param {any} locale - Client locale 服务。
     * @returns {string} 标题。
     */
    function titleOf(bundle, locale) {
      const title = bundle && bundle.meta && bundle.meta.title
      if (title === undefined || title === null) return bundle.name
      try {
        const text = locale && locale.resolveText(title)
        if (typeof text === 'string' && text !== '') return text
      } catch {
        // 解析失败就用包名，不影响升级。
      }
      return bundle.name
    }

    /**
     * 把本插件排到列表最后，其余保持宿主给的顺序。
     * 这样「全部更新」按顺序执行时，换掉自己这一步发生在最后，前面几行已经写完结果。
     * @param {any[]} bundles - 从注册表安装的插件。
     * @returns {any[]} 排好序的新数组。
     */
    function orderBundles(bundles) {
      return [...bundles].sort((left, right) => (left.name === SELF_NAME ? 1 : 0) - (right.name === SELF_NAME ? 1 : 0))
    }

    /** 一行状态对应的语气色。 */
    const TONES = {
      ready: 'ok',
      done: 'ok',
      restart: 'warn',
      blocked: 'warn',
      failed: 'error',
      updateFailed: 'error',
      inactive: 'error',
      checking: 'busy',
      updating: 'busy',
    }

    /**
     * 一行的状态文字。
     * @param {any} row - 一行。
     * @param {(key: string, params?: Record<string, unknown>) => string} t - 翻译函数。
     * @returns {string} 状态。
     */
    function statusText(row, t) {
      switch (row.status) {
        case 'pending': return t('pending')
        case 'checking': return t('checking')
        case 'latest': return t('latest')
        case 'ready': return t('ready')
        case 'blocked': return t(row.reason)
        case 'failed': return t('rowFailed', { reason: row.message === '' ? t('reasonUnknown') : row.message })
        case 'updating': return t('running')
        case 'done': return t('done')
        case 'restart': return t('restart')
        case 'inactive': return t('inactive', { reason: row.message === '' ? t('reasonNotRunning') : row.message })
        case 'updateFailed': return t('updateFailed', { reason: row.message === '' ? t('reasonUnknown') : row.message })
        default: return ''
      }
    }

    /**
     * 检查结果的统计，如「可更新 2 · 已是最新 12 · 装不了 2」。
     * @param {readonly any[]} rows - 所有检查过的行。
     * @param {(key: string, params?: Record<string, unknown>) => string} t - 翻译函数。
     * @returns {string} 统计句，全为 0 时为空串。
     */
    function countsText(rows, t) {
      const count = status => rows.filter(row => row.status === status).length
      const parts = []
      const ready = count('ready')
      const latest = count('latest')
      const blocked = count('blocked')
      const failed = count('failed')
      if (ready > 0) parts.push(t('countsReady', { n: ready }))
      if (latest > 0) parts.push(t('countsLatest', { n: latest }))
      if (blocked > 0) parts.push(t('countsBlocked', { n: blocked }))
      if (failed > 0) parts.push(t('countsFailed', { n: failed }))
      return parts.join(' · ')
    }

    /**
     * 「批量更新」标签页。
     * @param {any} props - 槽位传入的 `t`、`getManager` 与 `locale`。
     * @returns {any} 页面内容。
     */
    function BulkUpdateTab(props) {
      const t = translatorOf(props.t)
      const [rows, setRows] = React.useState([])
      const [phase, setPhase] = React.useState('idle')
      const [progress, setProgress] = React.useState(null)
      const [error, setError] = React.useState('')
      const [checkedAt, setCheckedAt] = React.useState(0)
      const [summary, setSummary] = React.useState(null)
      // 提醒要能被本插件自己被替换后重新挂载的实例读回来，所以初始化时先看存储。
      const [notice, setNotice] = React.useState(() => readNotice())
      const alive = React.useRef(true)
      const rowsRef = React.useRef(rows)
      rowsRef.current = rows
      // 回调里读最新的 t / locale / getManager，避免它们换引用时重跑整轮检查。
      const live = React.useRef({ t, locale: props.locale, getManager: props.getManager })
      live.current = { t, locale: props.locale, getManager: props.getManager }

      React.useEffect(() => {
        alive.current = true
        return () => { alive.current = false }
      }, [])

      const patchRow = React.useCallback((name, patch) => {
        setRows(current => current.map(row => (row.name === name ? { ...row, ...patch } : row)))
      }, [])

      /** 读出全部注册表插件，并发检查新版本，逐行写回结果。 */
      const scan = React.useCallback(async () => {
        if (!alive.current) return
        setPhase('reading')
        setProgress({ kind: 'listing' })
        setError('')
        setSummary(null)
        setNotice(null)
        writeNotice(null)
        setRows([])
        try {
          const { t: tr, locale, getManager } = live.current
          const manager = getManager()
          const answer = await callRemote((...args) => manager.listBundles(...args), [[{}], []])
          if (!alive.current) return
          if (!answer || answer.ok !== true) {
            setError(tr('checkFailed', { reason: errorText(answer && answer.error) || tr('reasonUnknown') }))
            setPhase('ready')
            setProgress(null)
            return
          }
          const bundles = orderBundles((answer.value || []).filter(bundle => bundle && bundle.installed && bundle.update === 'registry'))
          setRows(bundles.map(bundle => ({
            name: bundle.name,
            title: titleOf(bundle, locale),
            from: typeof bundle.version === 'string' ? bundle.version : '',
            to: '',
            registry: undefined,
            reason: '',
            message: '',
            selected: false,
            status: 'pending',
          })))
          let cursor = 0
          let done = 0
          /** 取下一个待检查的插件；多个 worker 轮流领取，同一个不会被领两次。 */
          const take = () => {
            if (cursor >= bundles.length) return undefined
            const bundle = bundles[cursor]
            cursor += 1
            return bundle
          }
          const worker = async () => {
            for (let bundle = take(); bundle !== undefined && alive.current; bundle = take()) {
              const title = titleOf(bundle, locale)
              setProgress({ kind: 'checking', current: Math.min(done + 1, bundles.length), total: bundles.length, name: title })
              patchRow(bundle.name, { status: 'checking' })
              let listed
              try {
                const result = await callRemote((...args) => manager.listVersions(...args), [[bundle.name, {}], [bundle.name]])
                done += 1
                if (!result || result.ok !== true) {
                  patchRow(bundle.name, { status: 'failed', message: errorText(result && result.error) })
                  continue
                }
                listed = result.value
              } catch (reason) {
                done += 1
                patchRow(bundle.name, { status: 'failed', message: (reason && reason.message) || String(reason) })
                continue
              }
              const from = typeof listed.installed === 'string' && listed.installed !== '' ? listed.installed : bundle.version
              const target = pickTarget(listed)
              if (target !== undefined) {
                patchRow(bundle.name, { status: 'ready', from, to: target.version, registry: listed.registry, selected: true })
                continue
              }
              const reason = blockedReason(listed)
              if (reason !== undefined) {
                patchRow(bundle.name, { status: 'blocked', from, to: listed.versions[0].version, reason })
                continue
              }
              patchRow(bundle.name, { status: 'latest', from })
            }
          }
          await Promise.all(Array.from({ length: Math.min(CHECK_CONCURRENCY, bundles.length) }, () => worker()))
          if (!alive.current) return
          setPhase('ready')
          setProgress(null)
          setCheckedAt(Date.now())
        } catch (reason) {
          if (!alive.current) return
          setError(live.current.t('checkFailed', { reason: (reason && reason.message) || String(reason) }))
          setPhase('ready')
          setProgress(null)
        }
      }, [patchRow])

      /**
       * 批量结束后的复核：装上了却没跑起来的插件——被更高优先级的层覆盖、激活失败，
       * 都会表现为“已选中但没有任何 entryId”。复核失败不影响已经完成的更新。
       * @param {readonly any[]} targets - 本次更新的行。
       * @returns {Promise<any[]>} 没跑起来的插件。
       */
      const recheckInactive = React.useCallback(async (targets) => {
        let answer
        try {
          const manager = live.current.getManager()
          answer = await callRemote((...args) => manager.listBundles(...args), [[{}], []])
        } catch {
          return []
        }
        if (!answer || answer.ok !== true || !Array.isArray(answer.value)) return []
        const index = new Map(answer.value.filter(bundle => bundle && bundle.name).map(bundle => [bundle.name, bundle]))
        const inactive = []
        for (const target of targets) {
          const bundle = index.get(target.name)
          if (bundle === undefined || bundle.enabled !== true) continue
          const rows = Array.isArray(bundle.rows) ? bundle.rows : []
          const running = rows.some(row => row && row.entryId !== undefined)
          if (bundle.error === undefined && (rows.length === 0 || running)) continue
          const reason = errorText(bundle.error) || live.current.t('reasonNotRunning')
          inactive.push({ name: target.name, title: target.title, reason })
          patchRow(target.name, { status: 'inactive', message: reason })
        }
        return inactive
      }, [patchRow])

      /**
       * 按顺序把勾选的插件全部升级，最后把「要重启」和「没跑起来」汇总成一条提醒。
       * 本插件自己的 bundle 排在最后：那一步会把本实例卸载，所以每更新完一个就先落盘。
       */
      const runAll = React.useCallback(async () => {
        const targets = rowsRef.current.filter(row => row.status === 'ready' && row.selected)
        if (targets.length === 0) return
        setPhase('running')
        setSummary(null)
        setError('')
        setNotice(null)
        writeNotice(null)
        const results = []
        for (let index = 0; index < targets.length; index++) {
          if (!alive.current) return
          const { t: tr, getManager } = live.current
          const fallback = {
            check: tr('reasonCheck'), install: tr('reasonInstall'), restore: tr('reasonRestore'),
            overridden: tr('reasonOverridden'), unknown: tr('reasonUnknown'),
          }
          const row = targets[index]
          setProgress({ kind: 'updating', current: index + 1, total: targets.length, name: row.title })
          patchRow(row.name, { status: 'updating', message: '' })
          let outcome
          try {
            const answer = await callRemote((...args) => getManager().updateBundle(...args), [
              [row.name, row.to, { registry: row.registry, requestId: crypto.randomUUID() }],
              [row.name, row.to],
            ])
            outcome = judge(answer, fallback)
          } catch (reason) {
            outcome = { status: 'updateFailed', message: (reason && reason.message) || String(reason) }
          }
          results.push({
            name: row.name,
            title: row.title,
            status: outcome.status,
            restartReason: outcome.restartReason,
            message: outcome.message,
          })
          // 这一步之后本实例可能已经被换掉：先写行、再落盘，最后才看还活着没有。
          if (alive.current) patchRow(row.name, outcome)
          writeNotice(buildNotice(results))
        }
        const inactive = alive.current ? await recheckInactive(targets) : []
        for (const row of inactive) {
          results.push({ name: row.name, title: row.title, status: 'inactive', message: row.reason })
        }
        if (!alive.current) return
        const built = buildNotice(results)
        // 统计从终态算，避免复核改了结论之后汇总还对不上。
        const fail = results.filter(row => row.status === 'updateFailed').length
        const restart = built === null ? 0 : built.restart.length
        const inactiveCount = built === null ? 0 : built.inactive.length
        setNotice(built)
        writeNotice(built)
        setPhase('ready')
        setProgress(null)
        setSummary({ ok: Math.max(0, targets.length - fail - restart - inactiveCount), fail, restart })
      }, [patchRow, recheckInactive])

      const toggle = React.useCallback((name) => {
        setRows(current => current.map(row => (row.name === name && row.status === 'ready' ? { ...row, selected: !row.selected } : row)))
      }, [])

      const readyRows = rows.filter(row => row.status === 'ready')
      const selected = readyRows.filter(row => row.selected).length
      const busy = phase === 'reading' || phase === 'running'
      const allSelected = readyRows.length > 0 && selected === readyRows.length

      let progressText = ''
      if (phase === 'running' || (progress && progress.kind === 'updating')) {
        progressText = progress && progress.kind === 'updating'
          ? t('updateProgress', { current: progress.current, total: progress.total, name: progress.name })
          : ''
      } else if (phase === 'reading') {
        progressText = progress && progress.kind === 'checking'
          ? t('scanning', { current: progress.current, total: progress.total, name: progress.name })
          : t('reading')
      } else if (summary !== null) {
        progressText = summary.restart > 0
          ? t('summaryRestart', { ok: summary.ok, fail: summary.fail, restart: summary.restart })
          : t('summary', { ok: summary.ok, fail: summary.fail })
      } else if (checkedAt > 0) {
        const counts = countsText(rows, t)
        const when = t('lastChecked', { time: new Date(checkedAt).toLocaleTimeString() })
        progressText = counts === '' ? when : when + ' · ' + counts
      }

      // 收尾提醒：需要重启才生效的，以及装上了但没跑起来的。
      let noticeView = null
      if (notice !== null) {
        const groups = []
        if (notice.restart.length > 0) {
          groups.push(h('div', { key: 'restart', className: 'dbu-notice-group' },
            h('div', { className: 'dbu-notice-title' }, restartTitle(notice, t)),
            h('div', { className: 'dbu-notice-items' }, notice.restart.map(item => t('itemWithReason', {
              name: item.title,
              reason: restartReasonText(item.reason, t),
            })).join(' · '))))
        }
        if (notice.inactive.length > 0) {
          groups.push(h('div', { key: 'inactive', className: 'dbu-notice-group' },
            h('div', { className: 'dbu-notice-title' }, t('inactiveNotice', { n: notice.inactive.length })),
            h('div', { className: 'dbu-notice-items' }, notice.inactive.map(item => t('itemWithReason', {
              name: item.title,
              reason: item.reason === '' ? t('reasonNotRunning') : item.reason,
            })).join(' · '))))
        }
        noticeView = h('div', { className: 'dbu-notice' }, groups)
      }

      return h('div', { className: 'dbu-wrap' },
        h('style', null, CSS),
        h('div', { className: 'dbu-head' },
          h('p', { className: 'dbu-intro' }, t('intro')),
          h('div', { className: 'dbu-actions' },
            progressText === '' ? null : h('span', { className: 'dbu-progress', title: progressText }, progressText),
            h('button', { type: 'button', className: 'dbu-btn', disabled: busy, onClick: () => { void scan() } }, t('check')),
            h('button', {
              type: 'button',
              className: 'dbu-btn dbu-btn-primary',
              disabled: busy || selected === 0,
              onClick: () => { void runAll() },
            }, t('updateAll', { count: selected })))),
        error === '' ? null : h('div', { className: 'dbu-hint', 'data-tone': 'error' }, error),
        noticeView,
        phase === 'idle'
          ? h('div', { className: 'dbu-empty' }, t('idleHint'))
          : null,
        phase === 'ready' && rows.length === 0
          ? h('div', { className: 'dbu-empty' }, t('noRegistry'))
          : null,
        readyRows.length === 0 ? null : h('div', { className: 'dbu-bar' },
          h('input', {
            type: 'checkbox',
            className: 'dbu-check',
            checked: allSelected,
            disabled: busy,
            'aria-label': t('selectAll'),
            onChange: () => {
              const next = !allSelected
              setRows(current => current.map(row => (row.status === 'ready' ? { ...row, selected: next } : row)))
            },
          }),
          h('span', null, t('selectAll'))),
        h('div', { className: 'dbu-list' },
          rows.map(row => h('div', { key: row.name, className: 'dbu-row', 'data-status': row.status },
            h('input', {
              type: 'checkbox',
              className: 'dbu-check',
              checked: row.status === 'ready' ? row.selected : (row.status === 'done' || row.status === 'restart'),
              disabled: row.status !== 'ready' || phase === 'running',
              onChange: () => { toggle(row.name) },
            }),
            h('div', { className: 'dbu-row-main' },
              h('div', { className: 'dbu-name' }, row.title),
              h('div', { className: 'dbu-pkg' }, row.name)),
            h('div', { className: 'dbu-ver' },
              row.to === ''
                ? (row.from === '' ? null : row.from)
                : [h('span', { key: 'from' }, row.from), h('span', { key: 'to', className: 'dbu-ver-to' }, ' → ' + row.to)]),
            h('div', { className: 'dbu-status', 'data-tone': TONES[row.status], title: statusText(row, t) }, statusText(row, t)))))
      )
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.pluginManager'],
      /**
       * 注册文案与「批量更新」标签页。
       * @param {any} ctx - 浏览器端插件上下文。
       */
      apply(ctx) {
        ctx.effect(() => {
          try {
            return ctx.locale.register(NS, { zh, en })
          } catch {
            // 文案登记失败不影响功能：下面还有内置中文兜底。
            return () => {}
          }
        }, 'dsh-plugin-bulk-upgrade: 文案')
        const t = ctx.locale.bind(NS)
        // 文案服务万一取不到，标签页仍然要有一个看得见的名字。
        const label = () => {
          try {
            const text = t('tab')
            return typeof text === 'string' && text !== '' ? text : zh.tab
          } catch {
            return zh.tab
          }
        }
        ctx.slots.inject('plugins.tab', () => ctx.slots.register({
          name: 'plugins.tab',
          id: 'bulk-update',
          order: 10,
          label,
          locale: NS,
          inject: () => ({ getManager: () => ctx.remote.pluginManager, locale: ctx.locale }),
        }, BulkUpdateTab))
      },
    }
  },
})
