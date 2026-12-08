# 鸿蒙迁移对照

桌面上游：[43ecdcf](https://github.com/yanpr1332/study-anchor/tree/43ecdcf66c3ef2581170a16e6e92ade71cdad242)。鸿蒙仓库原有演示保留在提交 `82ab161`。

## 原样复制与兼容副本

桌面原始模块的 Git blob 哈希：

| src/shared 文件 | 原始 blob |
| --- | --- |
| `planning-model.ts` | `4d71edc88c92efd28c037b77eef441f5faf8ef88` |
| `local-model.ts` | `5091d61d27e35177f461c7f8008bf0de221812a7` |
| `task-reminder-model.ts` | `33206fd6c631ab4a8cdd2b5988fdd3f7052a22d2` |
| `knowledge-model.ts` | `06bfc0e56d6a0e7aae61969807b54f1de17aa264` |
| `knowledge-search-text.ts` | `5e0c067fbb955d79e3c57096ae7f23dddfef5d9e` |
| `task-csv.ts` | `12e678542eeb77e6bec7936330fbe645d53ac600` |

- 原样运行：`planning-model.ts` 的日期验证、日期偏移；`knowledge-search-text.ts` 的搜索归一化；`task-reminder-model.ts` 是原样依赖，其通知调度尚未接入。
- 原样留档：`upstream/desktop/src/shared/` 中的三个原始文件。实际运行文件在 `entry/src/main/ets/vendor/desktop/`，保留原规则，只替换标准自有属性判断的调用、补一个已校验值的类型收窄，并把 CSV 的 UTF-8 计数接到 ArkTS 的编码器。上游许可一并复制。
- 鸿蒙专属重写：页面、数据库读写、计时生命周期与本地交互。CSV 使用原桌面解析器，导入边界由鸿蒙适配层负责。用户需预览并确认，不直接读取旧桌面数据库。

## 功能与差距

| 模块 | 本版实际实现 | 未迁移 |
| --- | --- | --- |
| 工作台/待办 | 统计、待办新增编辑完成、截止日期、标准桌面 CSV 预览导入、基础去重 | 复杂依赖、提醒、附件、撤销、CSV 自定义列映射 |
| 日历 | 日期翻页、本机日程新增编辑、截止待办联动、ICS 文本预览和导入 | 原生文件选择、同 UID 的更新/取消应用、外部日历 OAuth、系统提醒 |
| 知识/复习 | 笔记新增编辑和搜索、问答卡和简单到期调度 | PDF/录音、OCR/ASR、图谱、语义索引、复杂题型 |
| 专注/奖励 | 本机倒计时、完成历史、积分和休息兑换 | OS 级拦截、系统通知、桌面原计分政策全部对齐 |
| 规划 | 三天规则草案，确认后生成带截止日待办 | 复杂约束排程、AI 项目权限和模型 |
| 连接与共享 | 无联网、无账号、无自动上传 | Canvas、jAccount、邮箱、Notion、外部日历、团队协作及文件同步 |

不自动导入真实账户数据。SQLite 文件保留在应用沙盒，不承诺卸载后的保留。当前数据模型单工作区且有容量上限；后续跨设备需再做可恢复的迁移策略和真机验收。

## ICS 迁移补充

- 复制桌面 `ics-calendar.ts`（`8c1ce1ee81d63c25ebd529d159ebedcf5859a2be`）、`ics-timezone.ts`（`782d99f25f961c2385bc5231fd4a17857c40e6eb`）和 `fixed-calendar-model.ts`（`b3ec85dc95209ff99196e5263886181f8ba56754`）原件。运行版保留桌面解析和事件拆分；UTF-8 编码器与 IANA 时区桥接鸿蒙 API，未知时区和 DST 不唯一时不猜测。
- 当前入口粘贴文本，最多 120000 字符；先预览再确认。记录保存时间、地点、备注与来源 UID。重复项跳过，冲突保留原本地记录，不执行覆盖或删除。日历导入有 300 条本地容量上限。
- Mate 90 Pro 模拟器已实测两条合成日程（09:00–10:00 本地时间及 16:00–16:30 Asia/Shanghai），首次新增 2 条，再次新增 0 条且识别 2 条重复。未用真实账号或课表；不代表所有时区与重复规则已在鸿蒙验收。

## 真实数据迁移顺序与验收标准

| 模块 | 现在可用或本轮代码 | 还要完成和验证 |
| --- | --- | --- |
| 任务 | 本地待办、逾期日期、CSV 原版解析；原生选择 CSV | 桌面列映射、依赖及提醒、来回导入导出 |
| 课务与日历 | ICS 可导入；Canvas 课程/作业只读连接 | 本人依学校权限授权实测；后续受管 OAuth、课程日程与变更、jAccount 授权、Google/Outlook 日历 |
| 知识与复习 | 本地笔记、检索、复习卡；原生选择 MD/TXT/SRT/VTT | PDF、文档、OCR/ASR、图谱、可追溯引用和本地向量索引 |
| 邮箱/外部笔记 | 未接入 | 校邮只读优先；逐次批准的发信；Notion 权限和撤权 |
| 规划与 AI | 离线规则规划 | AI 项目授权边界、模型连接和不自动应用的计划草案 |
| 工作台、专注、奖励 | 基本本机工作台、计时、积分 | 安装包升级、通知和设备权限验证；不照搬桌面系统拦截 |
| 团队与同步 | 未接入 | 真实权限、成员/任务/附件，冲突恢复、逐文件授权、双设备演练 |

Canvas 上游模型 blob：`212e9766eada82912aa7da5a8fb07b57236e2483`，原样复用。鸿蒙负责 HTTPS 传输及文件选择；Canvas 只读 GET，固定主机并关闭自动跳转，默认不发送账号数据。课程与单门课程作业依 [Canvas 分页协议](https://developerdocs.instructure.com/services/canvas/basics/file.pagination) 继续读取，只允许同一 HTTPS 主机、同一接口；每次至多 8 页，每页至多 100 条。分页异常、循环或超限时不返回部分列表、不写入本机。读取结果只在明确确认后保存至本机；同来源作业保留本地版本。知识文件单份最多 40000 字符；不截断、不扫描、不跟随文档内链接。真实 Canvas 需要符合[交大平台要求](https://etc.sjtu.edu.cn/ccenter.html)，接口语义见 [Canvas 作业 API](https://institution.instructure.com/doc/api/assignments.html)。

0.4.0 验证：DevEco SDK 构建成功；本地 Mate 90 Pro 模拟器打开系统选取器，从 Download 选择合成 Markdown，预览全文，确认后出现本机笔记；既有待办、日历和积分仍可见。Canvas 入口打开；没有接入真实学校 Token 或读取实际作业。

## 0.5.0 字幕知识

- 直接复制桌面 `timed-transcript.ts`（原始 blob `659075a5fa795e396cbea105d268953c8821a93f`）。运行副本只适配 UTF-8 编码 API。原有解析规则、时间码和纯文本转换不重写。
- 系统选择 SRT/WebVTT 后保留有效段落的起止时间，按文件顺序呈现为一条可搜索的本机笔记。预览后才写入；单文件 512 KiB、正文 40000 字符，无静默截断。不含原音视频、自动转写或云同步。
- PDF：DevEco SDK 能编译原生原型，但所选 Mate 90 Pro 模拟器的系统映像未声明 [PDF Kit 的 PDFService.Core 能力](https://developer.huawei.com/consumer/en/doc/harmonyos-references/pdf-arkts-pdfservice/)，未能验收提取，故不计入已迁移；扫描件 OCR 也未接入。

## 0.7.0 学习数据备份

鸿蒙工作台可通过系统保存对话框导出未加密的 JSON 学习数据；恢复先显示各类记录数，再由用户确认合并。已有项保留，备份与现有记录 ID 独立；容量不足、格式错误和未知版本均拒绝整批写入。支持待办、日历、笔记和复习卡（含现有截止日期、事件时段、笔记来源名和复习进度），不含账号令牌、积分、专注历史、附件或 SQLite 原件。备份不超过 4 MiB。不要把私有备份上传至公开位置。

桌面 [local-backup.ts](https://github.com/yanpr1332/study-anchor/blob/43ecdcf66c3ef2581170a16e6e92ade71cdad242/src/main/local-backup.ts) 使用 Node SQLite 在线备份和多库校验清单，不能直接运行于鸿蒙；本版是鸿蒙学习数据交换格式，不读取桌面 SQLite 快照。

## 0.8.0 截止提醒

- 鸿蒙待办可填本地时间 HH:mm，重用桌面原始 `task-reminder-model.ts` 的本地截止校验和 15/30/60 分钟、24 小时阈值。工作台及待办列表显示逾期和接近截止的未完成记录，无时间的任务只按日期提醒。
- 这是应用内提示，不是系统通知，也不在应用关闭时送达。按[华为代理提醒开发指南](https://developer.huawei.com/consumer/en/doc/harmonyos-guides/agent-powered-reminder/)，后台代理提醒需要应用能力审批、对应签名配置及通知授权；当前模拟器演示包未申请也未验证，不冒充后台提醒。

## 0.9.0 日历冲突预览

保留原桌面 ICS 解析器；鸿蒙比较新增、重复和同来源冲突，列出文件与本机的日期、时间、地点和不同备注。默认保留现有记录；可明确选择把简单冲突另存为不带原 UID 的独立副本，重复系列不强行处理。本地账本不记录源 SEQUENCE，故不进行覆盖。含取消指令的文件拒绝整批写入，不删除本地记录。

## 0.10.0 本机知识摘录

搜索命中给出真实原文字段、文件名及对应字幕时间段；可在应用内查看全文，亦可将命中的正文和来源预填入复习卡答案，需另填问题并确认。复用桌面原始文本归一化及字幕时间码工具，不将本地内容发送到网络，不是语义检索或图谱。

## 0.11.0 多文件知识导入

系统选择器一次显式选择不超过 8 个 MD/TXT/SRT/VTT，每份 512 KiB、正文 40000 字符，整批至多 240000 字符。逐项预览，完全相同的正文保留已入库来源；不合规、正文超限或容量不足拒绝整批。确认后单次写入本机，保留各自文件名和字幕时间码。可以选取自行解压的 Notion Markdown，不读取 ZIP、子目录、附件或在线 Notion 数据。

## 0.12.0 Canvas 课程页面知识候选

通过 [Canvas Pages API](https://developerdocs.instructure.com/services/canvas/resources/pages) 只列出用户所选课程中的已发布且未标记锁定的页面。用户再点选一页读正文，复用桌面 HTML 纯文本提取，不渲染 HTML、图片或附件，也不执行页面内链接。确认后才把纯文本和同源页面标识保存到本机；旧版本不会被覆盖。不等同于 Canvas Modules、附件或真实账号验收。
