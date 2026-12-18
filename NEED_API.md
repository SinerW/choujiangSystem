# NEED_API.md · 后端接口需求清单

> 「实时抽奖系统」前后端接口契约。前端已按本清单完成 mock 实现（`admin-web/src/utils/mock.js` 可作为返回结构参考），
> 后端（Spring Boot 2.7.x，端口 8080）按此实现后，前端把 mock 开关改为 false 即可无缝联调。
> 文中「管理端」= admin-web（Vue 3），「小程序端」= miniprogram（微信原生）。
>
> **合计：REST 47 个 + WebSocket 端点 1 个。**

## 1. 全局约定

- 统一响应格式：`{ code, message, data }`，`code === 0` 表示成功；失败时 `message` 会直接展示给用户，写清楚原因（如「该奖项参与名单为空」）。人员管理后端（PeopleApi.md）错误字段名为 `msg`，前端 request 层已做 `msg`/`message` 兼容。
- 鉴权：REST 请求头 `Authorization: Bearer <token>`；WebSocket 把 token 附在连接 URL 上 `/ws?token=xxx`。token 无效/过期返回 HTTP 401。
- **号码规则（三端统一）**：每个奖项名单内的顺序即号码（1 起始）；删除某号后其余号码自动前移。
- 同一人可出现在多个奖项（各奖项人员集合独立，前端不查重）。
- 抽奖只在该奖项**自己的名单内**进行（跨奖项互不相关）。

## 2. 数据模型（建议）

| 实体 | 字段 | 说明 |
|------|------|------|
| Award 奖项 | id, name, quota, prize | name=奖项名称，quota=中奖人数(≥1)，prize=奖品内容（选填） |
| Participant 人员 | name, phone | phone 选填；属于某个奖项（1 奖项 — N 人员） |
| People 人员 | id, peopleCode, peopleName, peopleType, peopleCom, peopleOpenId | 全局人员池；peopleType：0 员工 / 1 访客；peopleCom：0 研发部 / 1 商务部 / 2 财务部门 / 4 总经办（**没有 3**）；✅ 后端已提供（见 3.3，全 POST） |
| Round 轮次（可选） | awardId, status, winners | status: idle/assigned/drawing/result；winners: `[{number, name}]` |
| Activity 活动 | id, activityCode, activityName, activityType, beginTime, endTime, enable | activityCode=活动编码（唯一，**新增不传由后端生成**，前缀 ACT）；activityType=活动类型（0 普通 / 1 问卷 / 2 抽奖，可能扩展，前端枚举见 `admin-web/src/utils/activityEnums.js`）；enable=是否启用（JSON 布尔，默认 true）；时间 ISO 带 T；✅ 后端已提供（见 3.4，全 POST） |
| UnActivityPeople 活动人员关联 | id, unCode, activityCode, peopleCode, enable, sign, createTime | 活动与人员按 activityCode + peopleCode 关联（**组合唯一**）；sign=签到标识（走后端 /sign 专用接口维护）；createTime 后端维护前端只读；✅ 后端已提供（见 3.4，全 POST）；姓名/部门/openId 不在记录上，前端拿 15 号人员池按 peopleCode 拼接展示 |
| UnActivityProblem 问卷题目 | id, problemCode, problemSignCode, activityCode, problemName, problemNum, problemNo, isRadio, enable, addTime, updateTime | 题目挂在活动 activityCode 下（问卷活动 activityType=1 专属）；problemCode=题目编码（**新增不传由后端生成**，前缀 UNPR，页面不展示、编辑时回传查重）；problemSignCode=问题标识码（统计用，同码允许多条不查重，新增不传由后端生成前缀 UNS，页面新建/编辑必填由用户填写）；problemNum=选项配置内容（长文本可空，语义以业务为准）；problemNo=问题顺序（可空，按活动查题按它升序）；isRadio/enable=布尔（新增默认 true）；addTime/updateTime 后端维护前端只读；✅ 后端已提供（见 3.6，全 POST） |
| Prize 奖品 | id, prizeCode, prizeName, prizeNum, enable, addTime, updateTime | prizeCode=奖品编码（唯一，不传由后端生成，前缀 PZ）；prizeNum=数量(≥0)；enable=是否启用（JSON 布尔，默认 true）；addTime/updateTime 后端维护前端只读；✅ 后端已提供（见 3.5，全 POST） |

## 3. REST 接口清单

### 3.1 管理端（12 个）

| # | 方法 | 路径 | 请求体 | data 出参 | 说明 |
|---|------|------|--------|-----------|------|
| 1 | POST | `/api/auth/login` | `{ username, password }` | `{ token }` | 登录（唯一免 token 接口） |
| 2 | GET | `/api/awards` | — | `[{ id, name, quota, prize, participantCount }]` | 奖项列表（列表不含人员明细） |
| 3 | POST | `/api/awards` | `{ name, quota, prize }` | 新建的奖项 | 新建（人员集合初始为空） |
| 4 | PUT | `/api/awards/{id}` | `{ name, quota, prize }` | — | 编辑（不覆盖已有人员集合） |
| 5 | DELETE | `/api/awards/{id}` | — | — | 删除奖项（级联删除其人员集合） |
| 6 | GET | `/api/awards/{id}/participants` | — | `[{ name, phone }]` | 某奖项人员列表（数组顺序即号码） |
| 7 | POST | `/api/awards/{id}/participants/import` | `{ text }`（多行文本，每行`姓名,手机号`或仅姓名） | 导入人数 | 批量导入（前端已按行解析，后端需再解析或约定改传数组） |
| 8 | POST | `/api/awards/{id}/participants` | `{ name, phone }` | — | 单个添加（追加到末尾） |
| 9 | DELETE | `/api/awards/{id}/participants/{number}` | — | — | 删除第 number 号（其余号码自动前移） |
| 10 | DELETE | `/api/awards/{id}/participants` | — | — | 清空该奖项名单 |
| 11 | POST | `/api/rounds/open` | `{ awardId }` | — | **开启本轮**：为该奖项人员分配号码并广播 ASSIGN（业务结果走 WS，HTTP 仅表示受理；校验失败如名单为空返回非 0 code） |
| 12 | POST | `/api/rounds/draw` | `{ awardId }` | — | **开始抽奖**：广播 DRAW_START → 延迟 2~3 秒 → 广播 DRAW_RESULT（同样结果走 WS） |

### 3.2 小程序端（1 个）

| # | 方法 | 路径 | 请求体 | data 出参 | 说明 |
|---|------|------|--------|-----------|------|
| 13 | POST | `/api/wx/getOpenId` | `{ code }` | `{ openid }` | wx.login 的 code 换 openid，**openid 需真实调微信 code2Session 换取**（2026-12-15 契约扩展：44 号扫码签到依赖 openid 绑定人员身份；2026-12-16 接口地址由 `/api/auth/wx-login` 调整为 `/api/wx/getOpenId`，换取失败/返回缺 openid 时小程序端降级传空串） |

投票页（pages/vote）目前为业务占位骨架，暂不需要接口；业务定稿后在此文档追加。

### 3.3 人员管理（7 个，✅ 后端已就绪 · 全 POST · 基础路径 `/api/admin/people`）

> 契约来源：`D:\workdoc\产品设计\抽奖系统\后端接口\PeopleApi.md`。约定：**全部 POST**（参数不进 URL、PUT/DELETE 不经网关）；鉴权暂不校验；错误字段名为 `msg`；`peopleCom` 部门枚举没有 3。

| # | 方法 | 路径 | 请求体 | data 出参 | 说明 |
|---|------|------|--------|-----------|------|
| 14 | POST | `/api/admin/people` | `{ peopleCode?, peopleName, peopleType, peopleCom, peopleOpenId }` | 新建的 People（含 id） | 新增；peopleName 必填；peopleCode 可选——**不传由后端生成**（表单新增），传了则校验唯一并采用（批量导入场景） |
| 15 | POST | `/api/admin/people/list` | —（`?type=0` 只查员工 / `?type=1` 只查访客，可不传查全部） | `[{ ...People }]` | 人员列表（type 在 URL query 上） |
| 16 | POST | `/api/admin/people/{id}` | — | People | 人员详情 |
| 17 | POST | `/api/admin/people/code/{code}` | — | People | 按员工编码查询 |
| 18 | POST | `/api/admin/people/openid/{openid}` | — | People | 按 openId 查询（抽奖场景：登录态换人员信息） |
| 19 | POST | `/api/admin/people/{id}/update` | 任意部分字段（同 14） | 更新后的 People | 更新（只覆盖传入字段） |
| 20 | POST | `/api/admin/people/{id}/delete` | — | — | 删除人员 |

> People 表暂无 `checkIn`（签到标识）/ `winAwardId`（中奖奖项）字段：签到状态在 unActivityPeople 关联表的 `sign` 字段上（见 3.4，「人员签到配置」页按活动维度展示）；中奖回填待开奖模块后端补充后在此追加接口。
>
> 批量导入：后端暂无导入接口，前端解析文本后逐行调 14 号（每行「编码,姓名,类型,部门」，失败即中止并提示已完成条数）。
>
> 人员二维码：前端 `qrcode` 库本地生成（占位内容「绑定/签到链接 + openId」）；微信原生小程序码后端已统一提供——**46 号** `/api/build/qrCode`（透传微信 getwxacodeunlimit，契约见 CommonApi.md 第 2 节，表格见 3.4 节），签到、问卷场景已接入，人员绑定等其余场景需要时直接复用。

### 3.4 活动管理 + 活动人员关联（13 个，21~29 号 ✅ / 43~44 号 ✅ / 46 号 ✅ / 48 号 ⚠️ 待后端开发 · 全 POST · 基础路径 `/api/admin/activity`、`/api/admin/unActivityPeople`、`/api/build`）

> 契约来源：`choujiangDemo/docs/ActivityApi.md`、`choujiangDemo/docs/UnActivityPeopleApi.md`。约定：**全部 POST**（参数不进 URL、PUT/DELETE 不经网关）；鉴权暂不校验；错误字段名为 `msg`；`enable`/`sign` 为 JSON 布尔值（非 0/1）；时间字段 ISO 格式带 `T`（前端展示自行转空格）；活动 1 — N 人员，人员从员工池（15 号）按 peopleCode 勾选加入。

| # | 方法 | 路径 | 请求体 | data 出参 | 说明 |
|---|------|------|--------|-----------|------|
| 21 | POST | `/api/admin/activity` | `{ activityName, activityType?, beginTime?, endTime?, enable? }` | 新建的 Activity（含 id、生成的编码） | 新增；activityName 必填；**activityCode 不传由后端生成**（前缀 ACT）；activityType 不传默认 0（普通活动）；传了时间则校验 begin <= end |
| 22 | POST | `/api/admin/activity/list` | —（`?enable=true` 只查生效 / `?enable=false` 只查未生效，可不传查全部） | `[{ ...Activity }]` | 活动列表（enable 在 URL query 上，按 id 倒序） |
| 23 | POST | `/api/admin/activity/{id}` | — | Activity | 活动详情 |
| 24 | POST | `/api/admin/activity/{id}/update` | 任意部分字段（同 21，可含 activityCode 参与查重） | 更新后的 Activity | 更新（只覆盖传入字段；时间窗口合并库中原值后校验） |
| 25 | POST | `/api/admin/activity/{id}/delete` | — | — | 删除活动（是否级联清理其人员关联记录文档未说明，待后端确认） |
| 26 | POST | `/api/admin/unActivityPeople` | `{ activityCode, peopleCode, unCode? }` | 新建的关联记录 | 添加活动人员；同组合重复报「该人员已在活动中」；**后端无批量接口，前端逐条循环调，失败即中止并提示已完成条数** |
| 27 | POST | `/api/admin/unActivityPeople/activity/{code}` | — | `[{ ...关联记录 }]` | 按活动编码查人员关联记录（无记录返回空数组 `[]`，不算错误） |
| 28 | POST | `/api/admin/unActivityPeople/{id}/sign` | — | 签到后的关联记录 | 签到（sign 置 true，**重复签到报错**）——管理端暂未消费，员工扫码签到由小程序端发起 |
| 29 | POST | `/api/admin/unActivityPeople/{id}/delete` | — | — | 移除活动人员（**按关联记录 id，非人员 id**；换绑活动/人员不支持 update，走删除重加） |
| 43 | POST | `/api/admin/unActivityPeople/sign/qrcode` | `{ activityCode, peopleCode }` | `{ token, expireSeconds }` | **签发扫码签到 token**（✅ 后端已就绪，契约见 UnActivityPeopleApi.md 第 9 节）：一人一码（重复签发旧码作废）、有效期 3 分钟（内存态，服务重启即失效）；**后端不产二维码图片**，前端拿 token 自行渲染；人员不在活动中报「该人员不在活动中： 活动编码 / 员工编码」 |
| 44 | POST | `/api/admin/unActivityPeople/sign/byToken` | `{ token, openid }` | 签到后的关联记录 | **扫码核销签到**（✅ 后端已就绪，契约见 UnActivityPeopleApi.md 第 10 节；**2026-12-15 契约变更：请求体新增 openid**，供后端按 peopleOpenId 绑定/核对人员身份，openid 获取失败时为空串，是否强校验由后端定）：sign 置 true，token 一次性、核销即焚（防截图重放）；无效/过期统一报「签到码无效或已过期，请重新生成」，已签到报「该人员已签到： 员工编码」；效果同 28 号（按关联记录 id 签到），本接口供小程序端扫码场景使用 |
| 46 | POST | `/api/build/qrCode` | 任意 map，**整体透传微信 getwxacodeunlimit**：`scene`（**微信必填**，≤32 个可见字符）/ `page`（扫码落地页路径）/ `env_version`（release/trial/develop）/ `width`（280~1280，默认 430）/ `check_path` 等微信原生参数均可直接传 | base64 PNG 字符串 | **生成微信小程序码**（✅ 后端已就绪，契约见 CommonApi.md 第 2 节；access_token 后端缓存约 1 小时，前端不要直连微信）：返回 data 为图片 base64，前端拼 `data:image/png;base64,` 直接展示；scene 业务参数自拼自解（扫码后小程序从 `options.scene` 取回，记得 decodeURIComponent）；⚠️ 2026-12-18 联调实测：微信侧失败（如 41030 目标版本无该页面）时后端同样按 code=0 返回，data 为错误 JSON 的 base64，照图片渲染会显示破图——需先在公众平台上传对应版本再出码；**联调必传 `env_version: "trial"`**（页面未发正式版时默认 release 报 page 不存在，正式发布后可去掉） |
| 48 | POST | `/api/admin/unActivityPeople/checkSign` | `{ token, openid }`（token = 扫码所得签到 token，后端由此定位活动与人员；openid = 13 号换取的登录态，兜底核对身份） | `{ signed, peopleCode, activityCode }` | **查询人员在本活动是否已签到**（⚠️ **待后端开发**；小程序签到页进页自检用）：已签到返回 `signed=true` + 人员/活动编码，小程序端直接跳功能导航页（`pages/nav/index`），不再展示「签到」按钮（避免重复核销报「该人员已签到」错）；未签到 `signed=false`；查询失败/接口未就绪时小程序端静默降级为正常签到流程，不阻塞 |

> 人员签到二维码（`admin-web/src/views/people/peopleSignQr.vue`，**2026-12-17 方案切换为小程序码**）：调 43 号签发 token 后，再调 **46 号** `/api/build/qrCode`（`scene` = 裸 token（微信 scene 上限 32 可见字符，「token=xxx」形式会超长）、`page` = `pages/checkin/index`、`env_version` 页面上可选 体验版/开发版/正式版，默认 trial）生成**微信小程序码**（base64 PNG 直接展示），带 mm:ss 失效倒计时与「重新生成」按钮，过期后重新签发即可；员工扫码**直接拉起小程序签到页**（无需再配置公众平台「扫普通链接二维码」URL 规则），从 `options.scene` 解析 token 点「签到」调 44 号核销（体验版/开发版联调需在公众平台上传对应版本并加入测试权限，见 `mini/README.md`；`peopleSign.vue` 弹窗二维码仍为旧占位格式，后续统一时再同步）。
>
> 问卷活动二维码（`admin-web/src/views/activity/questionQr.vue`，2026-12-15 新增，**2026-12-18 切换为小程序码**）：选择问卷活动（activityType=1）后调 **46 号** `/api/build/qrCode`（`scene` = 裸活动编码（微信 scene 上限 32 可见字符）、`page` = `pages/problem/index`、`env_version` 页面上可选 体验版/开发版/正式版，默认 trial，带「重新生成」按钮）生成**微信小程序码**（base64 PNG 直接展示），扫码**直接拉起小程序问卷页**（无需再配置公众平台「扫普通链接二维码」URL 规则），问卷页从 `options.scene` 解析 activityCode（parseActivityCode 已兼容裸值 / `activityCode=xxx` 两种形式）。搜索栏另有**题目下拉**（**2026-12-18 新增**，跟随所选活动调 38 号，按 problemNo 升序）与**小程序版本**下拉。活动栏旁按活动 `auto` 字段分支展示：**auto=true** 默认展示「距结束时间倒计时」，到点问卷自动关闭（由后端按 endTime 判定拒绝提交）；**auto=false** 展示**题目级启停按钮**（**2026-12-18 由活动级「停止问卷」（24 号）改为题目级**）：按所选题目的 `un_activity_problem.enable` 展示——true 展示「停止题目」、false 展示「开启题目」，开启与停止同走 **25 号题目部分更新**，只把新 enable 状态传给后端；**后端硬化点：问卷提交接口需按题目 enable 校验，enable=false 的题目小程序端不再接受该题答卷**。**2026-12-18 新增投票结果卡**（跟随上方所选问卷活动）：调 38 号查题目 + 47 号查答卷（⚠️ 待后端开发），前端按名次位汇总每个名次得票最多者，行数 = 题目 problemNum，人员姓名用 15 号池拼接。

### 3.5 奖品管理（6 个，✅ 后端已就绪 · 全 POST · 基础路径 `/api/admin/prize`）

> 契约来源：`D:\workdoc\产品设计\抽奖系统\后端接口\PrizeApi.md`。约定：**全部 POST**（参数不进 URL、PUT/DELETE 不经网关）；鉴权暂不校验；错误字段名为 `msg`；`enable` 为 JSON 布尔值（非 0/1）；时间字段 ISO 格式带 `T`（前端展示自行处理）。

| # | 方法 | 路径 | 请求体 | data 出参 | 说明 |
|---|------|------|--------|-----------|------|
| 30 | POST | `/api/admin/prize` | `{ prizeName, prizeNum, enable }` | 新建的 Prize（含 id、生成的编码） | 新增；prizeName 必填；**prizeCode 不传由后端生成**（前缀 PZ），传了则校验唯一并采用；enable 不传默认 true |
| 31 | POST | `/api/admin/prize/list` | —（`?enable=true` 只查启用 / `?enable=false` 只查停用，可不传查全部） | `[{ ...Prize }]` | 奖品列表（enable 在 URL query 上，按 id 倒序） |
| 32 | POST | `/api/admin/prize/{id}` | — | Prize | 奖品详情 |
| 33 | POST | `/api/admin/prize/code/{code}` | — | Prize | 按奖品编码查询 |
| 34 | POST | `/api/admin/prize/{id}/update` | 任意部分字段（同 30） | 更新后的 Prize | 更新（只覆盖传入字段；addTime 不可改，updateTime 后端自动刷新） |
| 35 | POST | `/api/admin/prize/{id}/delete` | — | — | 删除奖品 |

> 奖品（Prize）与奖项（Award，其 `prize` 字段目前为文本）的关系待业务定稿：是「奖项引用奖品」还是保持文本，确定后在此追加关联字段/接口；抽中扣减库存同理。

### 3.6 问卷题目 + 答卷（9 个，36~42 号 ✅ 后端已就绪 / 45 号、47 号 ⚠️ 待后端开发 · 全 POST · 基础路径 `/api/admin/unActivityProblem`、`/api/admin/unProblemPeople`）

> 契约来源：`choujiangDemo/docs/UnActivityProblemApi.md`。问卷活动（activityType=1，见 3.4）专属：题目挂在活动 activityCode 下，换活动=删除重建。约定同 3.3/3.4：**全部 POST**；错误字段名为 `msg`；`isRadio`/`enable` 为 JSON 布尔值（多选需显式传 `isRadio: false`，不传一律按单选处理）；时间字段 ISO 带 `T`。
> 注意：后端无「答案数量」字段——`problemNum` 为选项配置内容长文本（如 `非常满意|满意|一般`，语义以业务定稿为准）；此前需求中的「答案数量（单选默认 1）」概念未落库，业务定稿后在此追加。

| # | 方法 | 路径                                             | 请求体 | data 出参 | 说明 |
|---|------|------------------------------------------------|--------|-----------|------|
| 36 | POST | `/api/admin/unActivityProblem`                 | `{ activityCode, problemName, problemSignCode, problemNum?, problemNo?, isRadio?, enable? }` | 新建的题目（含 id、生成的编码） | 新增；problemName/problemSignCode 必填；**problemCode 不传由后端生成**（前缀 UNPR；标识码 problemSignCode 不传后端生成前缀 UNS）；isRadio/enable 不传默认 true；problemNo 传了不能为负 |
| 37 | POST | `/api/admin/unActivityProblem/list`            | —（`?enable=true` 只查启用 / `?enable=false` 只查禁用，可不传查全部） | `[{ ...题目 }]` | 题目列表（enable 在 URL query 上，按 id 倒序） |
| 38 | POST | `/api/admin/unActivityProblem/activity/{code}` | — | `[{ ...题目 }]` | 按活动编码查题目列表（**按 problemNo 升序**，同序号按 id 兜底；无题目返回空数组 `[]`，不算错误） |
| 39 | POST | `/api/admin/unActivityProblem/code/{code}`     | — | 题目 | 按问题编码查询 |
| 40 | POST | `/api/admin/unActivityProblem/{id}`            | — | 题目 | 题目详情 |
| 41 | POST | `/api/admin/unActivityProblem/{id}/update`     | 任意部分字段（problemCode 传了会和别的问题查重；problemSignCode 传了即改，不查重） | 更新后的题目 | 更新（只覆盖传入字段；addTime 不可改，updateTime 后端自动刷新） |
| 42 | POST | `/api/admin/unActivityProblem/{id}/delete`     | — | — | 删除题目（删除是否影响已提交的答卷数据待后端确认） |
| 45 | POST | `/api/admin/unProblemPeople/commit/answer`     | `{ ProblemCode, AnswerPeople, ProblemAnswer }` | 新建的答卷记录 | **问卷答卷提交**（⚠️ 待后端开发；存 `un_problem_people` 表）：每题一行——`ProblemCode`=问题编码（39 号可反查题目）、`AnswerPeople`=答题人员工编码（peopleCode，openid 经 18 号换取）、`ProblemAnswer`=该题全部名次答案按「\|\|」拼接的字符串（内容为人员 peopleCode，顺序即名次）；重复提交策略待后端确认（建议按 ProblemCode+AnswerPeople 幂等覆盖或报「已提交过答卷」） |
| 47 | POST | `/api/admin/unProblemPeople/activity/{code}`   | — | `[{ id, problemCode, answerPeople, problemAnswer }]` | **按活动编码查答卷列表**（⚠️ **待后端开发**；查 `un_problem_people` 表，problemCode 关联 38 号题目）：无答卷返回空数组 `[]` 不算错误；管理端投票结果卡（questionQr.vue 第二卡片）消费——前端把每份答卷 problemAnswer 按「\|\|」拆开，每个名次位统计各 peopleCode 出现次数，取得票**最多**者展示，行数 = 题目 problemNum；卡片另展示参与人数（answerPeople 去重） |

## 4. WebSocket 协议（关键）

- 端点：`ws://<host>:8080/ws?token=xxx`，握手时校验 token（`HandshakeInterceptor`），失败拒绝连接。
- 消息统一 JSON：`{ "type": "...", "awardId": 1, "data": {} }`。[index.vue](../../WXWork/1688857366788498/Cache/File/2026-12/index.vue)
- 小程序端连接凭证：13 号 wx-login 返回体里的 `token`（`mini/src/utils/openid.js` 的 fetchWsToken 缓存复用，`mini/src/utils/ws.js` 负责连接/心跳/断线重连）；连接身份即该 token 对应用户，PROBLEM_RESULT 按此点对点下发。

| type | 方向 | data 内容 | 时机 |
|------|------|-----------|------|
| ASSIGN | 服务端 → 多端 | 管理端等广播版：`{ awardId, awardName, assignedCount }`；该奖项每个用户端点对点版：`{ awardId, awardName, number }` | 11 号接口受理后 |
| DRAW_START | 服务端 → 所有端 | `{ awardId, awardName }` | 12 号接口受理后立即 |
| DRAW_RESULT | 服务端 → 所有端 | `{ awardId, awardName, winners: [{ number, name }] }` | DRAW_START 后延迟 2~3 秒（制造开奖悬念） |
| PROBLEM_RESULT | 服务端 → 指定用户端（点对点） | `{ activityCode, answers: [{ problemCode, problemName, ranks: [{ rank, peopleCode, peopleName, voteCount }] }] }`：answers 为**该连接用户本人**的答卷逐题结果，ranks 按其提交名次顺序，voteCount 为该名次所选人员的得票数 | 问卷统计就绪时按人推送（⚠️ **待后端开发**：复用同一 `/ws` 端点与连接表，按 token→user 点对点下发；小程序结果页 `mini/src/pages/result` 已按此契约消费） |
| PING | 客户端 → 服务端 | 无 | 每 25s 心跳；回 `{type:"PONG"}` 或忽略均可 |

### 后端实现要点

1. **11/12 号接口的 HTTP 响应不承载业务结果**，前端状态机全靠 WS 推送驱动；HTTP 只表示指令受理成功/失败。
2. ASSIGN 需区分广播版（管理端展示总数）与点对点版（用户端展示自己的号码），`winners[].number` 必须与点对点下发的 `number` 同一套编号。
3. 需维护在线连接表（token/userId → WebSocketSession），支持按人点对点推送与全局广播。
4. 消息为 JSON 字符串；乱序/断线由客户端重连兜底，服务端可不做补偿推送（如需补推「当前轮次状态」接口，另行追加）。
5. Spring Boot 侧建议：`spring-boot-starter-websocket` + `TextWebSocketHandler` + `HandshakeInterceptor`；中奖名单可先内存/落库均可。
6. 问卷结果 PROBLEM_RESULT ⚠️ **待后端开发**：问卷统计就绪（现场触发）后按人点对点推送本人各名次得票，结果页数字 0→票数滚动展示；voteCount 口径（实时票数 or 终局票数）与触发时机由后端定。

## 5. 接口消费方映射（谁在用）

| 前端文件 | 消费内容 |
|----------|---------|
| `admin-web/src/views/Console.vue` | 2~12 号 REST + WS 的 ASSIGN / DRAW_START / DRAW_RESULT |
| `admin-web/src/views/Login.vue` | 1 号 POST /auth/login |
| `admin-web/src/views/people/people.vue` | 14~20 号 REST（人员管理，✅ 后端已就绪） |
| `admin-web/src/views/activity/index.vue` | 21~25 号（活动 CRUD）+ 26/27/29 号（活动人员关联，人员从 15 号人员池勾选）REST（✅ 后端已就绪） |
| `admin-web/src/views/people/peopleSign.vue` | 22 号（活动下拉）+ 27 号（按活动编码查关联记录，sign 即签到状态）+ 前端本地生成签到二维码 |
| `admin-web/src/views/people/peopleSignQr.vue` | 22 号（活动下拉，前端过滤 activityType=0）+ 27 号（`?sign=false` 只查未签到）+ 43 号（签发 token）+ 46 号（scene=裸 token 生成小程序码，base64 直接展示；env_version 页面可选，默认 trial；带失效倒计时）；投票结果卡已于 2026-12-18 迁至 questionQr.vue |
| `admin-web/src/views/prize/index.vue` | 30~35 号 REST（奖品管理，✅ 后端已就绪） |
| `admin-web/src/views/activity/questionIndex.vue` | 22 号（活动列表，前端过滤 activityType=1 只留问卷活动）+ 36/38/41/42 号（新增/按活动查题/更新/删除题目，✅ 后端已就绪） |
| `admin-web/src/views/activity/questionQr.vue` | 22 号（活动下拉，前端过滤 activityType=1）+ **题目下拉**（38 号，跟随所选活动，按 problemNo 升序）+ **25 号题目启停**（**2026-12-18 由 24 号活动级停止改为题目级**：按所选题目 enable 展示「停止题目」/「开启题目」，同一接口只传新 enable 状态）+ 46 号（**2026-12-18 起**：scene=裸活动编码生成小程序码，page=pages/problem/index，base64 直接展示；env_version 页面可选，默认 trial，带「重新生成」；auto=true 展示到 endTime 的倒计时）+ **2026-12-18 新增投票结果卡**（跟随所选问卷活动）：38 号（题目）+ 47 号（答卷列表，⚠️ 待后端开发；前端按名次位汇总每名次得票最多者，行数 = problemNum，人员姓名用 15 号池拼接） |
| `miniprogram/pages/login` | 13 号 POST /auth/wx-login |
| `mini/src/pages/checkin` | **2026-12-18 新增进页自检**：48 号 `/checkSign`（⚠️ 待后端开发，openid + token 查是否已签到）——已签到 `redirectTo` 功能导航页 `pages/nav/index`（携带 openid/peopleCode，**2026-12-18 新增页面**，问卷/签到两个入口栏，落地处理业务占位）；未签到走 44 号 `/sign/byToken`（扫码核销签到，附 openid；token 从扫码启动参数 scene（**小程序码**，管理端 46 号生成，scene=裸 token）/ q / token 解析，单按钮页面；openid 经 13 号 wx-login 换取并缓存于本地） |
| `mini/src/pages/problem` | 38 号（按活动编码查题目，problemNo 升序）+ 27 号（按活动编码查人员关联记录）+ 18 号（按 openid 定位答题人身份）+ 15 号（人员池拼接下拉选项姓名；⚠️ 全池含 openId 会下发到端上，介意的话后端可在 27 号记录上冗余姓名字段，前端即可去掉 15 号）+ 45 号（提交答卷，每题一行）；openid 经 13 号 wx-login 换取并缓存于本地；活动编码从扫码启动参数 q / scene / activityCode 解析（管理端二维码内容 `${origin}/question?activityCode=ACTxxx`，2026-12-15）；**45 号全部提交成功后 redirectTo `pages/result`（携带 openId，2026-12-17）** |
| `mini/src/pages/result` | 18 号（openId→peopleCode 定位答题人）+ 15 号（人员池兜底拼姓名）+ 13 号（fetchWsToken 取 WS 握手 token）+ WS PROBLEM_RESULT（本人各题各名次得票，数字 0→票数滚动展示；⚠️ 消息待后端开发）；WS 地址由 VITE_API_BASE_URL 推导（http→ws，拼 `/ws?token=`）；断线自动重连 5 次，失败页面提供「重新连接」 |
| `miniprogram/pages/number` | WS 的 ASSIGN（显示我的号码）/ DRAW_START（呼吸待开）/ DRAW_RESULT（中奖高亮+振动） |

## 6. 建议实现顺序

1. **先通链路**：WS 端点 + 1 / 2 / 3 / 7 / 11 / 12 → 登录、建奖项、导入名单、跑通「开启→开奖」全流程。
2. **再补细节**：4 / 5 / 6 / 8 / 9 / 10（编辑删除、单个添加、按号码删除、清空）+ 14~20（人员管理，✅ 后端已提供）+ 21~29（活动管理 + 活动人员关联，✅ 后端已提供）+ 30~35（奖品管理，✅ 后端已提供）+ 36~42（问卷题目，✅ 后端已提供）。
3. **最后**：13 号 wx-login。

## 7. 联调开关（后端就绪后前端切换）

| 项目 | 文件 | 改动 |
|------|------|------|
| 管理端 | `admin-web/.env.development` | `VITE_USE_MOCK=false`，重启 dev |
| 小程序端 | `miniprogram/config/config.js` | `USE_MOCK=false`，填真实 `BASE_URL` / `WS_URL`；开发者工具勾选「不校验合法域名」 |
