import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 代理配置：本地开发时前端请求统一走 5173，由 vite 转发到后端 8080
// 联调时若后端端口不同，只需改下面两处 target
export default defineConfig({
  // 部署子路径：管理端发布在 http://<host>/lottery/ 下访问（nginx 按 /lottery/ 挂 dist 产物）。
  // 资产引用与 import.meta.env.BASE_URL 随之变为 /lottery/，router（history 模式）与
  // request.js 401 跳转均从 BASE_URL 取值；本地 dev 也挂 /lottery（http://localhost:5173/lottery/）
  base: '/lottery/',
  plugins: [vue()],
  server: {
    // 监听所有网卡：局域网内手机/其他电脑可通过 http://<本机IP>:5173 访问（npm run dev 后终端打印 Network 地址）
    // 注意这会把 dev server 暴露给整个局域网，仅限内网开发期使用；API/WS 代理仍由本机 vite 转发到 8080，target 无需改
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      // REST 代理：/api/** -> http://localhost:8080/api/**
      '/api': {
        // target: 'http://47.96.169.61:6099',
        target: 'http://localhost:6099/lotterySystem',
        changeOrigin: true
      },
      // WebSocket 代理：ws://localhost:5173/ws -> ws://localhost:8080/ws
      '/ws': {
        // target: 'ws://http://172.17.127.104:6099',
        target: 'ws://localhost:6099/lotterySystem',
        ws: true
      }
    }
  }
})
