/**
 * dsh-plugin-bulk-upgrade — 宿主端。
 *
 * 本插件只在浏览器端贡献界面（插件页的「批量更新」标签页），宿主端不注册任何
 * 服务、路由或工具，因此这里只有一个空的 apply。
 * @module dsh-plugin-bulk-upgrade
 */

/**
 * 挂载本插件的宿主行。
 * @param {import('@deepseek-ai/cordis').Context} ctx - 本插件行的宿主上下文。
 */
export function apply(ctx) {
  ctx.logger.debug('dsh-plugin-bulk-upgrade: 仅浏览器端插件，宿主端无操作')
}
