# NEED_API.md · 后端接口需求清单

> 「实时抽奖系统」前后端接口契约。前端已按本清单完成 mock 实现（`admin-web/src/utils/mock.js` 可作为返回结构参考），
> 后端（Spring Boot 2.7.x，端口 8080）按此实现后，前端把 mock 开关改为 false 即可无缝联调。
> 文中「管理端」= admin-web（Vue 3），「小程序端」= miniprogram（微信原生）。
>
> **合计：REST 48 个 + WebSocket 端点 1 个。**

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
| People 人员 | id, peopleCode, peopleName, peopleType, peopleCom, peopleOpenId | 全局人员池；peopleType：0 员工 / 1 访客 / 2 老板；peopleCom：0 研发部 / 1 商务部 / 2 财务部门 / 4 总经办（**没有 3**）；✅ 后端已提供（见 3.3，全 POST） |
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
| 15 | POST | `/api/admin/people/list` | —（`?type=0` 只查员工 / `?type=1` 只查访客 / `?type=2` 只查老板，可不传查全部） | `[{ ...People }]` | 人员列表（type 在 URL query 上） |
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

### 3.4 活动管理 + 活动人员关联（14 个，21~29 号 ✅ / 43~44 号 ✅ / 46 号 ✅ / 48~49 号、54 号 ⚠️ 待后端开发 · 全 POST · 基础路径 `/api/admin/activity`、`/api/admin/unActivityPeople`、`/api/admin/unPrizePeople`、`/api/build`）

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
| 49 | POST | `/api/admin/unActivityPeople/checkSignByOpenid` | `{ openid }`（13 号换取的登录态 openid） | `{ signed, peopleCode, activityCode }` | **按 openId 查人员在当前普通活动是否已签到**（⚠️ **待后端开发**；功能导航页 `pages/nav/index` 进页自检用——手上只有登录态 openid 没有扫码 token，区别于 48 号）：后端定位当前普通活动（activityType=0 中 id 最大即最新创建的一条；无普通活动按无活动处理），按 peopleOpenId=openid 找人员并查其关联记录（27 号同款 un_activity_people 表）sign 字段——已签到返回 `signed=true` + peopleCode/activityCode（导航页留守并补齐 peopleCode）；未签到/不在活动/无普通活动 `signed=false`（导航页自动转签到页）；查询异常走统一错误格式，小程序端降级处理不阻塞；**enable 过滤口径待定**（peopleSign.vue 已支持一键关闭活动，2026-12-20——活动关闭后本查询如何表现需与后端对齐，建议限定 enable=true，否则关闭后已签用户会被小程序端转去签到页） |
| 54 | POST | `/api/admin/unPrizePeople/activity/{code}` | — | `[{ ...UnPrizePeople, prizeName, prizeNum, prizeEnable }]`（UnPrizePeopleDetail 联表结构，字段见 UnPrizePeopleApi.md 数据模型） | **按活动查票号分配/中奖记录**（⚠️ **待后端开发**；查 un_prize_people 表，联表 prize，与 27 号「按活动查关联记录」同构）：console.vue「人员配置」抽屉消费——前端只取 `winNumber` 非 null 的**中奖行**，按 peopleCode 把中奖奖项（prizeName）标记到成员列表（中奖后人员跨活动禁用不再参与后续抽奖，见 PrizeApi.md 接口 9 的「中奖者跨活动禁用」）；同一人可能多行（每奖项一行）；无记录返回空数组 `[]` 不算错误；**接口就绪前管理端该列恒显示「—」（前端已做失败降级）** |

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

### 3.6 问卷题目 + 答卷（13 个，36~42 号、50~53 号 ✅ 后端已就绪 / 45 号、47 号 ⚠️ 待后端开发 · 全 POST · 基础路径 `/api/admin/unActivityProblem`、`/api/admin/unProblemPeople`）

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
| 45 | POST | `/api/admin/unProblemPeople/commit/answer`     | `{ ProblemCode, AnswerPeople, ProblemAnswer }` | 新建的答卷记录 | **问卷答卷提交**（⚠️ 待后端开发；存 `un_problem_people` 表）：每题一行——`ProblemCode`=问题编码（39 号可反查题目）、`AnswerPeople`=答题人员工编码（peopleCode，openid 经 18 号换取）、`ProblemAnswer`=该题全部名次答案按「\|\|」拼接的字符串（内容为人员 peopleCode，顺序即名次）；重复提交策略待后端确认（建议按 ProblemCode+AnswerPeople 幂等覆盖或报「已提交过答卷」）；**51 号关闭问卷后本接口一律拒绝**（msg「问卷所属活动已结束: …」） |
| 47 | POST | `/api/admin/unProblemPeople/activity/{code}`   | — | `[{ id, problemCode, answerPeople, problemAnswer }]` | **按活动编码查答卷列表**（⚠️ **待后端开发**；查 `un_problem_people` 表，problemCode 关联 38 号题目）：无答卷返回空数组 `[]` 不算错误；管理端投票结果卡（questionQr.vue 第二卡片）消费——前端把每份答卷 problemAnswer 按「\|\|」拆开，每个名次位统计各 peopleCode 出现次数，取得票**最多**者展示，行数 = 题目 problemNum；卡片另展示参与人数（answerPeople 去重） |
| 50 | POST | `/api/admin/unActivityProblem/push/problem`    | `{ problemCode }` | 回库反查后的题目完整对象（本次前端未消费） | **推送当前问卷题（✅ 后端已就绪，契约见 UnActivityProblemApi.md 第 9 节）**：向所有在线小程序 WS 用户广播一条 PROBLEM_START（单题信息）；**补发机制（2026-12-20 后端新增）**：推送成功后该题记为服务端「当前题」，任何用户在其后建立连接（晚登录/断线重连）握手成功即**自动补发一次**同样消息，重复调本接口 = 手动重推（覆盖当前题），调 51 号关闭问卷后「当前题」清空、停止补发；客户端须按 problemCode 去重（见第 4 节 PROBLEM_START 行）；questionQr.vue 题目启停在「开启题目」成功后联动调用（推送失败不回滚开启状态，可重新开启重推；「停止题目」不广播） |
| 51 | POST | `/api/admin/unActivityProblem/close/{code}`    | — | 得票统计预览数组：每行 `{ activityCode, problemCode, peopleCode, resultCount }`，resultCount 为各名次票数按「\|\|」拼接（`第一名票数\|\|第二名票数\|\|…`） | **关闭问卷（✅ 后端已就绪，契约见 UnActivityProblemApi.md 第 8 节）**：路径参数为**活动编码**——把当前时间写入 activity.endTime（重复调用幂等刷新重统计）；关闭后该活动下所有题目**答题提交与修改一律拒绝**（45 号返回 `问卷所属活动已结束: …`），并**清空「当前题」停止 50 号补发**；返回值为关闭即统计的得票预览（暂未落库：题内按总票数降序、只含得过票员工、enable=false 记录也计入、名次数以 problemNum 为上限多出按脏数据忽略）；⚠️ 管理端尚未消费——questionQr.vue 加「关闭问卷」按钮联动统计、与 52 号实时看板/PROBLEM_RESULT 推送的关系待业务定稿 |
| 52 | POST | `/api/admin/unProblemPeople/count/console`     | `{ problemCode }` | `{ problemCode, rankCount, winners: [{ rank, peopleCode, votes }] }` | **大屏看板：本题各名次得票最多员工（✅ 后端已就绪，UnActivityProblemApi.md 接口 10，注意基路径是 unProblemPeople）**：前一名次获胜者在后续所有名次不再参选（每人最多占一个名次）、同票按 peopleCode 字典序取先、某名次全员 0 票时该名次 `peopleCode=null`（不给 0 票的人「发奖」）；数据源优先落库（题目禁用时生成）、未落库实时计算不写库，投票进行中调用也正确；questionQr.vue 投票结果卡数据源（2026-12-20 起替代 47 号前端聚合，每题一调，姓名由 15 号池拼接），参与人数展示随之停用（52 号不返回该值，47 号就绪后可恢复） |
| 53 | POST | `/api/admin/unProblemPeople/count/people`      | `{ problemCode, peopleCode }` | `{ problemCode, peopleCode, rankCount, resultCount, votes }`：votes 数组**下标 0 = 第一名**、没得过票的名次也是 0 | **单人统计：某员工在本题各名次的得票数（✅ 后端已就绪，UnActivityProblemApi.md 接口 11）**：不在名单/未作答/未统计也全 0 不报错；**小程序端主路径是订阅 WS PROBLEM_RESULT**（题目关闭统计后按人定向推送，见第 4 节），本接口作离线兜底/刷新——错过推送重进问卷页时主动拉一次（mini/src/pages/problem 的「我的得票」卡） |

## 4. WebSocket 协议（关键）

- 端点：`ws://<host>:8080/ws?token=xxx`，握手时校验 token（`HandshakeInterceptor`），失败拒绝连接。
- 消息统一 JSON：`{ "type": "...", "awardId": 1, "data": {} }`（awardId 仅抽奖类消息有值，PROBLEM_START 恒为 null）。
- **2026-12-20 契约刷新**：下表以 `choujiangDemo/docs/WebSocketPrompt.md`（后端出品）为准——token 有效期 12h 且后端重启内存态全失效，客户端**连续 2 次连接失败须清缓存重新 wx.login 换新 token**（小程序端 `mini/src/utils/ws.js` 已实现：指数退避 2s 起 ×2 上限 30s + token 自愈）；真机正式环境必须 `wss://` 并在小程序后台登记 socket 合法域名。
- 小程序端连接凭证：13 号 wx-login 返回体里的 `token`（`mini/src/utils/openid.js` 的 fetchWsToken 缓存复用，`mini/src/utils/ws.js` 负责连接/心跳/断线重连）；连接身份即该 token 对应用户，PROBLEM_RESULT 按此点对点下发。

| type | 方向 | data 内容 | 时机 |
|------|------|-----------|------|
| ASSIGN | 服务端 → 客户端 | `"007"`（定向推送，本人分到的号码字符串） | 开启一轮抽奖后号码分配 |
| DRAW_START | 服务端 → 客户端 | `{ awardId, roundNo, onlineCount }` | 广播：开启一轮抽奖 |
| DRAW_RESULT | 服务端 → 客户端 | `{ number, openid, roundNo }`（中奖号码 / 中奖人 openid / 轮次），据此高亮 | 广播：开奖结果 |
| PROBLEM_RESULT | 服务端 → 指定用户端（点对点，各自数据不同） | `{ problemCode, peopleCode, rankCount, resultCount, votes }`：votes 数组**下标 0 = 第一名**、没得过票的名次也是 0，resultCount 为同数据的「\|\|」拼接串 | **题目关闭统计后按人逐个推送（✅ 后端已就绪，2026-12-20 shape 刷新——旧 `{ activityCode, answers: [...] }` 整卷结构作废）**：管理端单题禁用（接口 6，`enable=false`）落库统计后，按 openId 反查人员编码逐个下发该题本人得票；小程序问卷页订阅并内联展示「我的得票」（mini/src/pages/problem），53 号 REST 作离线兜底；断线期间的推送**不补发**，靠 53 号兜底 |
| PROBLEM_START | 服务端 → 客户端 | `{ activityCode, problemCode, problemName, problemNo, problemNum }`（单题信息） | **广播：问卷开题**（管理端调 **50 号** `POST /api/admin/unActivityProblem/push/problem`，body 只需 `problemCode`，✅ 后端已就绪）。**补发机制（2026-12-20 后端更新）**：推送成功后该题记为服务端「当前题」，任何用户在其后建立连接（晚登录/断线重连）握手成功即自动补发一次同样消息，无需管理端重复推送（重复调 50 号 = 手动重推覆盖当前题；调 51 号 close 关闭问卷后清空当前题、不再补发）。**客户端按 problemCode 去重（必做，WebSocketPrompt.md 第 5 节行为 7）**：已展示/已作答的题不再重复 toast/跳转/重答（mini 端 `utils/answered.js`：已答落 storage 跨页面实例持久、已展示为会话级内存，杀掉重进重新提示一次）；问卷页按广播单题**直接渲染展示**（不再 38 号拉全量；字段不全时才降级 38 号补齐，REST 为双保险）；nav 页停留时收到广播/补发先去重再 toast 跳转 |
| PING | 客户端 → 服务端 | 无 | 每 25s 心跳；回 `{type:"PONG"}` 或忽略均可 |

> ⚠️ 上表 ASSIGN / DRAW_* 结构 2026-12-20 起按 WebSocketPrompt.md 刷新，旧结构（awardName / winners 数组等）作废，admin-web 的 Console.vue / 抽奖大屏若按旧结构消费需与后端核对；PROBLEM_RESULT shape 同日刷新（旧整卷 `{ activityCode, answers: [...] }` 作废，改单题 `{ problemCode, votes: [...] }` 点对点）。

### 后端实现要点

1. **11/12 号接口的 HTTP 响应不承载业务结果**，前端状态机全靠 WS 推送驱动；HTTP 只表示指令受理成功/失败。
2. ASSIGN 需区分广播版（管理端展示总数）与点对点版（用户端展示自己的号码），`winners[].number` 必须与点对点下发的 `number` 同一套编号。
3. 需维护在线连接表（token/userId → WebSocketSession），支持按人点对点推送与全局广播。
4. 消息为 JSON 字符串；乱序/断线由客户端重连兜底，服务端可不做补偿推送（如需补推「当前轮次状态」接口，另行追加）。
5. Spring Boot 侧建议：`spring-boot-starter-websocket` + `TextWebSocketHandler` + `HandshakeInterceptor`；中奖名单可先内存/落库均可。
6. 问卷结果 PROBLEM_RESULT ✅ **后端已就绪（2026-12-20）**：管理端单题禁用（接口 6，`enable=false`）落库统计后按人点对点推送本人该题各名次得票（votes 下标 0 = 第一名）；小程序问卷页内联展示，不补发——断线用户由 53 号 REST 兜底；结果页 `mini/src/pages/result` 按旧整卷契约消费、暂无入口。

## 5. 接口消费方映射（谁在用）

| 前端文件 | 消费内容 |
|----------|---------|
| `admin-web/src/views/Console.vue` | 2~12 号 REST + WS 的 ASSIGN / DRAW_START / DRAW_RESULT |
| `admin-web/src/views/Login.vue` | 1 号 POST /auth/login |
| `admin-web/src/views/people/people.vue` | 14~20 号 REST（人员管理，✅ 后端已就绪） |
| `admin-web/src/views/activity/index.vue` | 21~25 号（活动 CRUD）+ 26/27/29 号（活动人员关联，人员从 15 号人员池勾选）REST（✅ 后端已就绪） |
| `admin-web/src/views/people/peopleSign.vue` | 22 号（活动下拉）+ 27 号（按活动编码查关联记录，sign 即签到状态）+ **24 号（2026-12-20 新增：操作列「开启/关闭」一键切换活动 enable，部分更新只传 enable 字段）** + 前端本地生成签到二维码 |
| `admin-web/src/views/people/peopleSignQr.vue` | 22 号（活动下拉，前端过滤 activityType=0）+ 27 号（`?sign=false` 只查未签到）+ 43 号（签发 token）+ 46 号（scene=裸 token 生成小程序码，base64 直接展示；env_version 页面可选，默认 trial；带失效倒计时）；投票结果卡已于 2026-12-18 迁至 questionQr.vue |
| `admin-web/src/views/prize/index.vue` | 30~35 号 REST（奖品管理，✅ 后端已就绪） |
| `admin-web/src/views/activity/questionIndex.vue` | 22 号（活动列表，前端过滤 activityType=1 只留问卷活动）+ 36/38/41/42 号（新增/按活动查题/更新/删除题目，✅ 后端已就绪） |
| `admin-web/src/views/activity/questionQr.vue` | 22 号（活动下拉，前端过滤 activityType=1）+ **题目下拉**（38 号，跟随所选活动，按 problemNo 升序）+ **25 号题目启停**（**2026-12-18 由 24 号活动级停止改为题目级**：按所选题目 enable 展示「停止题目」/「开启题目」，同一接口只传新 enable 状态）+ **50 号逐题推送**（**2026-12-20 新增**：「开启题目」保存 enable 成功后联动调用推送接口广播 PROBLEM_START，推送失败仅警告不回滚开启状态、可重新开启重推）+ 46 号（**2026-12-18 起**：scene=裸活动编码生成小程序码，page=pages/problem/index，base64 直接展示；env_version 页面可选，默认 trial，带「重新生成」；auto=true 展示到 endTime 的倒计时）+ **投票结果卡**（跟随所选问卷活动）：38 号（题目）+ **52 号（2026-12-20 起替代 47 号前端聚合）**：每题一调 count/console 取「各名次得票最多员工」（前名次获胜者不参选/同票字典序/0 票名次显示「—」，姓名用 15 号池拼接）；原 47 号调用与「已有 N 人参与投票」展示停用（52 号不返回该值，47 号就绪可恢复） |
| `miniprogram/pages/login` | 13 号 POST /auth/wx-login |
| `mini/src/pages/checkin` | **2026-12-18 新增进页自检**：48 号 `/checkSign`（⚠️ 待后端开发，openid + token 查是否已签到）——已签到 `redirectTo` 功能导航页 `pages/nav/index`（携带 openid/peopleCode，**2026-12-18 新增页面**，问卷/签到两个入口栏，落地处理业务占位）；未签到走 44 号 `/sign/byToken`（扫码核销签到，附 openid；token 从扫码启动参数 scene（**小程序码**，管理端 46 号生成，scene=裸 token）/ q / token 解析，单按钮页面；openid 经 13 号 wx-login 换取并缓存于本地） |
| `mini/src/pages/nav` | 48 号（**2026-12-20 改**：token 传空串、仅凭 openid 查当前普通活动签到状态——已签到留守导航页、未签到自动转签到页；openid URL 参数优先，缺省 13 号登录态换取；查询失败时仅 checkin 页带全 openid+peopleCode 的留守）；入口栏为 问卷 / 抽奖（**2026-12-20 签到入口改为抽奖**；问卷入口已落地：navigateTo 跳 `pages/problem/index` 携带 openid/peopleCode；**停留本页时监听 WS 开题广播/补发**——PROBLEM_START 到达先按 problemCode 去重（`utils/answered.js`：已作答 storage 持久 + 已展示会话级内存，防答题返回本页触发重连补发被反复弹回，WebSocketPrompt.md 第 5 节行为 6/7）再 toast 题干并跳问卷页（URL 透传广播单题四项 problemCode/problemName/problemNo/problemNum + activityCode，问卷页进页即渲染单题）；**另收 PROBLEM_RESULT（2026-12-20 新增）**：markVotes 落 storage + toast「有题目的得票结果已出，可进问卷查看」，不跳转（payload 无题干/名次上下文，问卷页回放展示）；onShow 连接 / onHide、onUnload 断开，ws.js 单例连接由问卷页接管；抽奖入口仍业务占位，抽奖页 mini 端尚未创建） |
| `mini/src/pages/problem` | **2026-12-20 逐题推送改造（契约来源 WebSocketPrompt.md + UnActivityProblemApi.md 第 9 节）：入口仅剩 nav 页「问卷」入口（URL 携带 openid/peopleCode；2026-12-15 的扫码进入废弃）**；问卷模型 = 管理端 50 号逐题广播 PROBLEM_START（单题 data 含 activityCode/problemCode/problemName/problemNo/problemNum；**服务端记「当前题」，晚连/重连用户连接建立即自动补发一次**）：本页只展示「当前广播的这道题」——nav 广播跳转 URL 直带题目四项进页即渲染，字段不全时降级 38 号按题补齐（REST 双保险）；**补发去重（openProblem 守卫）**：同题重发不重置作答、已答的题不再重答（`utils/answered.js` storage 记忆跨页面实例，onLoad 播种 answeredMap；页面空闲收到已答题补发时展示「已提交」态而非无限等待）；拉 27 号（答卷名单，inList 校验 + 下拉选项，同活动连播多题只拉一次）+ 15 号（人员池拼姓名；⚠️ 全池含 openId 会下发到端上，介意的话后端可在 27 号记录上冗余姓名字段，前端即可去掉 15 号）；答题人身份 nav 直传 peopleCode 优先（免 18 号反查），无直传走 18 号按 openid 兜底；openid 直传缺失时经 13 号换取；WS 握手 token 由 fetchWsToken 解决（13 号返回体 token，缓存复用，ws.js 连续失败自动清缓存重登自愈）；**45 号每题一行提交（「提交本题」单题调用），答完记入 answeredMap + storage 原地等下一题；本人得票（2026-12-20 新增）：订阅 WS PROBLEM_RESULT（题目关闭统计后按人定向推送，votes 下标 0 = 第一名）内联展示「我的得票」卡，storage（answered.js myProblemVotes）跨页面实例回放，错过推送（离线）重进已答题时 53 号 count/people 兜底拉一次（身份就绪时序由 init 尾部补拉）；⚠️ 结果页跳转时机属业务待定点——后端已提供 51 号 close/{活动编码} 关闭问卷（写 endTime、拒绝后续提交、清空当前题、返回得票统计预览），接线待业务定稿，暂不跳转** |
| `mini/src/pages/result` | ⚠️ **2026-12-20 起暂无入口**：逐题推送模型下本人得票改在问卷页内联展示（WS PROBLEM_RESULT 推送 + 53 号兜底），整卷提交跳转已随逐题模型移除；本页仍按旧整卷契约消费 PROBLEM_RESULT（`{ activityCode, answers: [...] }`，**该 shape 已作废**），若被打开将收不到可渲染的数据；页面保留待业务定（改造成单题得票回放 / 删除 / 由「关闭问卷」广播唤起） |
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
