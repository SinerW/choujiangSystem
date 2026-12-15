/**
 * 接口定义（示例，替换为实际后端接口）
 */
import { http } from '@/request'
import { getToken } from '@/utils/auth'

export default {
  // 示例：登录
  login: (data) => http.post('api/login', data, { loading: true, loadingText: '登录中' }),
  // 示例：获取用户信息
  getUserInfo: () => http.get('api/user/info', {}, { silent: true }),
  // 示例：上传文件
  uploadFile: (filePath) => {
    return new Promise((resolve, reject) => {
      uni.uploadFile({
        url: (import.meta.env.VITE_API_BASE_URL || '') + 'api/upload',
        filePath,
        name: 'file',
        header: { Authorization: getToken() || '' },
        success: (res) => {
          try {
            const body = JSON.parse(res.data)
            body.code === 0 ? resolve(body.data) : reject(body)
          } catch (e) {
            reject(e)
          }
        },
        fail: reject,
      })
    })
  },
}
