/**
 * 分享 mixin：在页面中混入即可启用分享
 * 使用方式（Composition API 页面）：
 *   <script setup> 中直接写 onShareAppMessage 即可，无需本 mixin
 * 使用方式（Options API 页面）：
 *   mixins: [shareMixin]
 */
export const shareMixin = {
  onShareAppMessage() {
    return {
      title: 'uni-app v3 纯净模板',
      path: '/pages/index/index',
    }
  },
  onShareTimeline() {
    return {
      title: 'uni-app v3 纯净模板',
    }
  },
}

export default shareMixin
