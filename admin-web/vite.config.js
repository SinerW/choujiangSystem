import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 代理配置：本地开发时前端请求统一走 5173，由 vite 转发到后端 8080
// 联调时若后端端口不同，只需改下面两处 target
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      // REST 代理：/api/** -> http://localhost:8080/api/**
      '/api': {
        target: 'http://192.168.2.33:8080',
        // target: 'http://localhost:8080',
        changeOrigin: true
      },
      // WebSocket 代理：ws://localhost:5173/ws -> ws://localhost:8080/ws
      '/ws': {
        // target: 'ws://localhost:8080',
        target: 'http://192.168.2.33:8080',
        ws: true
      }
    }
  }
})
