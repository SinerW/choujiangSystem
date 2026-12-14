<template>
  <!-- 登录页不带布局，其余页面统一走「侧边栏 + 头部」导航布局 -->
  <router-view v-if="isBare" />
  <div v-else class="layout">
    <!-- ===== 左侧边栏：Logo + 可折叠菜单 ===== -->
    <aside class="sidebar" :class="{ collapsed }">
      <div class="logo-box">
        <span class="logo-icon">🎰</span>
        <span v-if="!collapsed" class="logo-text">实时抽奖后台</span>
      </div>
      <el-menu
        :collapse="collapsed"
        :collapse-transition="false"
        router
        :default-active="route.path"
        background-color="transparent"
        text-color="rgba(255, 255, 255, 0.85)"
        active-text-color="#ffe27a"
        class="sidebar-menu"
      >
        <el-menu-item index="/home">
          <el-icon><HomeFilled /></el-icon>
          <template #title>首页</template>
        </el-menu-item>
        <!-- 父菜单分组：点击父菜单展开子菜单，再点子菜单进入页面 -->
        <el-sub-menu index="system" popper-class="sidebar-popper">
          <template #title>
            <el-icon><Setting /></el-icon>
            <span>系统管理</span>
          </template>
          <el-menu-item index="/people">人员管理</el-menu-item>
          <el-menu-item index="/prize">奖品管理</el-menu-item>
        </el-sub-menu>
        <el-sub-menu index="activity-config" popper-class="sidebar-popper">
          <template #title>
            <el-icon><Calendar /></el-icon>
            <span>活动配置</span>
          </template>
          <el-menu-item index="/people/sign">人员签到配置</el-menu-item>
          <el-menu-item index="/console">抽奖配置</el-menu-item>
          <el-menu-item index="/activity/question">问卷配置</el-menu-item>
          <!-- 活动列表页保持可达（新菜单未指定其归属，先挂在「活动配置」下，不需要的话删掉这行即可） -->
          <el-menu-item index="/activity">活动管理</el-menu-item>
        </el-sub-menu>
      </el-menu>
    </aside>

    <!-- ===== 右侧：头部 + 内容区 ===== -->
    <div class="layout-body">
      <header class="layout-header">
        <div class="header-left">
          <!-- 汉堡按钮：折叠/展开侧边栏 -->
          <el-icon class="collapse-btn" :size="20" @click="collapsed = !collapsed">
            <Expand v-if="collapsed" />
            <Fold v-else />
          </el-icon>
          <span class="page-title">{{ pageTitle }}</span>
        </div>
        <div class="header-right">
          <el-tag :type="statusType" effect="dark" size="small">WS：{{ wsStatus }}</el-tag>
          <el-dropdown @command="handleCommand">
            <span class="user-box">
              <el-icon class="avatar" :size="26"><UserFilled /></el-icon>
              <span class="user-name">管理员</span>
              <el-icon :size="12"><CaretBottom /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="logout">退出登录</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>
      <main class="layout-main">
        <router-view />
      </main>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { connectWs, closeWs, onWs } from './utils/ws'

const route = useRoute()
const router = useRouter()

// 登录页与 bare 标记页（如签到二维码独立页，仅从首页卡片新标签页打开）不渲染布局，直接裸渲染路由组件
const isBare = computed(() => route.path === '/login' || route.meta.bare === true)

// 页面标题（取路由 meta.title）
const pageTitle = computed(() => route.meta.title || '')

// 侧边栏折叠状态（汉堡按钮切换）
const collapsed = ref(false)

// WS 连接状态全局唯一展示（App 不卸载，无需取消订阅）
const wsStatus = ref('连接中…')
const statusType = computed(() =>
  wsStatus.value === '已连接' ? 'success' : wsStatus.value === '模拟模式' ? 'warning' : 'info'
)

const onWsOpen = ({ mock }) => { wsStatus.value = mock ? '模拟模式' : '已连接' }

onMounted(() => {
  onWs('_open', onWsOpen)
  // 已登录（含刷新后直达任意页面）则建立 WebSocket
  if (sessionStorage.getItem('token')) connectWs()
})

function handleCommand(command) {
  if (command === 'logout') {
    closeWs()
    sessionStorage.removeItem('token')
    router.push('/login')
  }
}
</script>

<style scoped>
.layout {
  display: flex;
  min-height: 100vh;
}

/* ===== 左侧边栏 ===== */
.sidebar {
  width: 220px;
  flex-shrink: 0;
  height: 100vh;
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #1668dc 0%, #0a94ff 100%);
  border-radius: 0 0 20px 0;
  transition: width 0.2s;
  overflow: hidden;
}
.sidebar.collapsed {
  width: 64px;
}
.logo-box {
  height: 56px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 16px;
  color: #fff;
  flex-shrink: 0;
}
.sidebar.collapsed .logo-box {
  justify-content: center;
  padding: 0;
}
.logo-icon { font-size: 22px; }
.logo-text { font-size: 17px; font-weight: 700; white-space: nowrap; }

.sidebar-menu {
  border-right: none;
  background: transparent;
}
.sidebar-menu:not(.el-menu--collapse) {
  width: 100%;
}
.sidebar :deep(.el-menu-item:hover) {
  background: rgba(255, 255, 255, 0.12);
}
.sidebar :deep(.el-menu-item.is-active) {
  background: rgba(255, 255, 255, 0.2);
}
.sidebar :deep(.el-sub-menu__title:hover) {
  background: rgba(255, 255, 255, 0.12);
}

/* ===== 右侧头部 ===== */
.layout-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.layout-header {
  position: sticky;
  top: 0;
  z-index: 10;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 20px;
  background: #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06);
}
.header-left {
  display: flex;
  align-items: center;
  gap: 14px;
}
.collapse-btn {
  cursor: pointer;
  color: #606266;
}
.page-title {
  font-size: 16px;
  font-weight: 600;
  color: #303133;
}
.header-right {
  display: flex;
  align-items: center;
  gap: 16px;
}
.user-box {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  color: #303133;
}
.avatar { color: #1677ff; }
.user-name { font-size: 14px; }

/* ===== 内容区 ===== */
.layout-main {
  flex: 1;
  background: #f5f7fa;
}
</style>

<style>
/* 折叠态子菜单弹出层（teleport 到 body，scoped 样式无法覆盖，需全局样式） */
.sidebar-popper,
.sidebar-popper .el-menu--popup {
  background: #1668dc;
  border-radius: 8px;
}
.sidebar-popper .el-menu-item:hover {
  background: rgba(255, 255, 255, 0.12);
}
.sidebar-popper .el-menu-item.is-active {
  background: rgba(255, 255, 255, 0.2);
}
</style>
