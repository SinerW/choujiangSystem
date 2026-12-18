<template>
  <!-- 首页：模块导航页，登录后落地页；点击卡片进入对应功能模块（与左侧菜单保持一致） -->
  <div class="home-page">
    <div class="welcome-bar">
      <div class="welcome-title">🎰 你好，管理员！欢迎回来</div>
      <div class="welcome-sub">点击下方模块卡片进入对应功能页面</div>
    </div>

    <div class="module-grid">
      <el-card
        v-for="m in modules"
        :key="m.name"
        shadow="hover"
        class="module-card"
        :class="{ disabled: m.disabled }"
        @click="handleModuleClick(m)"
      >
        <div class="module-icon">{{ m.icon }}</div>
        <div class="module-name">
          {{ m.name }}
          <el-tag v-if="m.disabled" size="small" type="info" effect="plain">开发中</el-tag>
        </div>
        <div class="module-desc">{{ m.desc }}</div>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { useRouter } from 'vue-router'

const router = useRouter()

// 模块导航清单：与 App.vue 左侧菜单保持一致，新增页面时两处同步维护
// blank: true 的卡片例外 —— 点击在浏览器新标签页打开，不进左侧菜单（两处不保持同步）
const modules = [
  // { path: '/people', icon: '👥', name: '人员管理', desc: '员工 / 访客名单维护与批量导入' },
  // { path: '/prize', icon: '🎁', name: '奖品管理', desc: '奖品信息维护、启用与停用' },
  { path: '/people/sign/qr', icon: '✅', name: '人员签到', desc: '活动人员签到', blank: true },
  { path: '/lottery/slot-machine', icon: '🎛️', name: '年会抽奖', desc: '奖品抽奖活动', blank: true },
  // { path: '/activity', icon: '📅', name: '活动管理', desc: '活动创建、生效时间与人员配置' },
  // 问卷二维码独立页：选问卷活动（activityType=1）出码供微信扫码答题；auto=true 倒计时到结束时间，auto=false 手动停止
  { path: '/activity/question/qr', icon: '📝', name: '问卷调查', desc: '问卷活动二维码与停止控制', blank: true }
]

// 卡片点击：blank 标记的模块用 window.open 在浏览器新标签页打开，其余站内跳转
function handleModuleClick(m) {
  if (m.disabled) return
  if (m.blank) {
    window.open(router.resolve(m.path).href, '_blank')
    return
  }
  router.push(m.path)
}
</script>

<style scoped>
.home-page {
  padding: 20px;
}
.welcome-bar {
  padding: 26px 28px;
  border-radius: 12px;
  background: linear-gradient(135deg, #1668dc 0%, #0a94ff 100%);
  color: #fff;
  margin-bottom: 20px;
}
.welcome-title {
  font-size: 20px;
  font-weight: 700;
}
.welcome-sub {
  margin-top: 6px;
  font-size: 13px;
  opacity: 0.85;
}

/* ===== 模块卡片网格 ===== */
.module-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px;
}
.module-card {
  cursor: pointer;
  text-align: center;
  transition: transform 0.2s;
}
.module-card:hover {
  transform: translateY(-4px);
}
.module-card.disabled {
  cursor: not-allowed;
  opacity: 0.6;
}
.module-icon {
  font-size: 34px;
  line-height: 1;
  margin-bottom: 10px;
}
.module-name {
  font-size: 15px;
  font-weight: 600;
  color: #303133;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.module-desc {
  margin-top: 6px;
  font-size: 12px;
  color: #909399;
}
</style>
