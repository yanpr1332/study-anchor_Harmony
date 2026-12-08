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
