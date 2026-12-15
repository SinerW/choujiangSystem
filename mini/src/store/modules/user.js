import { defineStore } from 'pinia'
import { getToken, setToken, removeToken, getUserInfo, setUserInfo, removeUserInfo } from '@/utils/auth'

export const useUserStore = defineStore('user', {
  state: () => ({
    token: getToken() || '',
    userInfo: getUserInfo() || null,
  }),
  getters: {
    isLoggedIn: (state) => !!state.token,
    nickname: (state) => (state.userInfo && state.userInfo.nickname) || '未登录',
  },
  actions: {
    setLoginInfo({ token, userInfo }) {
      this.token = token || ''
      this.userInfo = userInfo || null
      setToken(this.token)
      setUserInfo(this.userInfo)
    },
    logout() {
      this.token = ''
      this.userInfo = null
      removeToken()
      removeUserInfo()
    },
  },
})
