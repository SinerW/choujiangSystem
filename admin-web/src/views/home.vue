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
        @click="!m.disabled && router.push(m.path)"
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
const modules = [
  { path: '/people', icon: '👥', name: '人员管理', desc: '员工 / 访客名单维护与批量导入' },
  { path: '/prize', icon: '🎁', name: '奖品管理', desc: '奖品信息维护、启用与停用' },
  { path: '/people/sign', icon: '✅', name: '人员签到配置', desc: '活动人员签到规则配置' },
  { path: '/console', icon: '🎛️', name: '抽奖配置', desc: '奖项设置、开启本轮与开奖控制' },
  { path: '/activity', icon: '📅', name: '活动管理', desc: '活动创建、生效时间与人员配置' },
  // 业务占位，后续在此扩展：问卷配置（页面与路由未定，先占位不可点击）
  { path: '', icon: '📝', name: '问卷配置', desc: '问卷题目与选项配置', disabled: true }
]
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
