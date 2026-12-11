<template>
  <div class="login-page">
    <el-card class="login-card">
      <div class="login-title">🎰 实时抽奖系统</div>
      <div class="login-sub">管理端登录</div>
      <el-form :model="form" @submit.prevent>
        <el-form-item>
          <el-input v-model="form.username" placeholder="账号" :prefix-icon="User" />
        </el-form-item>
        <el-form-item>
          <el-input
            v-model="form.password"
            type="password"
            placeholder="密码"
            show-password
            :prefix-icon="Lock"
            @keyup.enter="handleLogin"
          />
        </el-form-item>
        <el-button type="primary" class="login-btn" :loading="loading" @click="handleLogin">登 录</el-button>
      </el-form>
      <div v-if="useMock" class="mock-tip">⚠️ 当前为 mock 离线演示模式（账号 admin / admin123）</div>
    </el-card>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { User, Lock } from '@element-plus/icons-vue'
import { login } from '../api'
import { connectWs } from '../utils/ws'

// 离线演示开关：mock 模式预填演示账号，方便快速进入
const useMock = import.meta.env.VITE_USE_MOCK === 'true'
const form = ref({ username: 'admin', password: useMock ? 'admin123' : '' })
const loading = ref(false)
const router = useRouter()

async function handleLogin() {
  if (!form.value.username || !form.value.password) {
    ElMessage.warning('请输入账号和密码')
    return
  }
  loading.value = true
  try {
    const data = await login(form.value)
    sessionStorage.setItem('token', data.token)
    connectWs() // 登录成功后建立 WebSocket（mock 模式下为本地模拟）
    router.push('/home') // 登录后进入首页（模块导航页）
  } catch (e) {
    ElMessage.error(e.message || '登录失败')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-page {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100vh;
  background: linear-gradient(135deg, #409eff 0%, #7b5cff 100%);
}
.login-card {
  width: 380px;
  padding: 8px 12px;
  border-radius: 12px;
}
.login-title {
  text-align: center;
  font-size: 24px;
  font-weight: 700;
  color: #303133;
}
.login-sub {
  text-align: center;
  color: #909399;
  font-size: 13px;
  margin: 6px 0 22px;
}
.login-btn {
  width: 100%;
}
.mock-tip {
  margin-top: 14px;
  text-align: center;
  color: #e6a23c;
  font-size: 12px;
}
</style>
