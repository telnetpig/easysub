// 核心记录字段字典（工程评审第 9 项·轻量版）：只写 JSDoc typedef，不开启类型检查、不参与运行。
// 这是订阅 / 付款 / 同步记录等形状的唯一权威定义；改字段先改这里，再改 store / 同步 / 桌面适配三层。
// 约定：日期一律 'YYYY-MM-DD' 字符串（billing-date.js 的 parseYMD 校验），时间戳为 ISO 字符串；
// id 的双形状是本项目最重要的坑：本地/网页层用数字编号，同步层用 UUID 字符串，两层之间靠映射转换，
// 绝不能把一层的 id 直接塞进另一层（分类排序不落盘 bug 即源于此）。

/**
 * 订阅记录（store.state.subscriptions 的元素；同步 kind='subscriptions'）
 * @typedef {Object} Subscription
 * @property {number|string} id 本地/网页层为数字编号，同步层为 UUID
 * @property {string} name 服务名称（必填）
 * @property {number} amount 续费金额（买断时为买断金额）；非负
 * @property {number} premium_amount 溢价金额，可负（负数=折价，与剩余价值同币种时净额抵扣）；买断恒为 0
 * @property {string} premium_currency 溢价金额的币种（与订阅币种解耦，如电话卡溢价付人民币、订阅本身美元计价）；缺省=订阅币种
 * @property {number|null} remaining_value 剩余价值快照（创建时定格）；null=官方正价（按 amount 计）；买断恒为 null
 * @property {string} remaining_currency 剩余价值的币种（与订阅币种解耦，余额型/异币种实付按实付币种记账）；缺省=订阅币种；remaining_value 为 null 时不生效；买断恒为订阅币种
 * @property {string} currency 币种代码，如 'CNY'
 * @property {'recurring'|'one_time'} billing_type 周期订阅 / 买断
 * @property {'day'|'week'|'month'|'year'} cycle 周期单位（买断时无意义）
 * @property {number} cycle_count 每几个周期续一次，正整数
 * @property {string|null} plan 套餐名
 * @property {string|null} icon 图标（emoji 或图片 URL）
 * @property {string|null} url 服务网址
 * @property {string|null} notes 详细笔记（与 remark 独立保存）
 * @property {string|null} remark 简短备注（列表与删除确认里展示的副标题优先用它，其次 plan）
 * @property {string|null} ipv4
 * @property {string|null} ipv6
 * @property {number|string|null} category_id 所属分类 id；null=未分类（虚拟桶，不是真实分类）
 * @property {number|string|null} payment_method_id 支付方式 id
 * @property {number|string|null} bundle_id 套餐组合 id
 * @property {string} start_date 支付实际发生日期（收购场景=入手日，非周期起点）
 * @property {string|null} end_date 结束日期；付款日期不得晚于它（legacy 行豁免）
 * @property {number|null} billing_anchor_day 锚定日 1–31；仅 month/year 周期有值，其余为 null
 * @property {string|null} next_renewal_date 下次续费日期，手动填写、不自动推导；周期订阅必填（仅 CSV 导入可暂缺），买断恒为 null
 * @property {string|null} last_renewed_at 上次续费日期（legacy 播种第二行的来源）
 * @property {string|null} trial_end 试用结束日期
 * @property {string|null} cancel_by 取消截止日期
 * @property {string} card_last4 付款卡末四位（'' 或四位数字）
 * @property {string} card_expiry 付款卡有效期 'MM/YY'（'' 表示无）
 * @property {string[]} family_members 家庭成员名列表
 * @property {string} remind_days_before 提醒提前天数，逗号分隔字符串，如 '7,6,5,4,3,2,1,0,-1,-2,-3'
 * @property {boolean} is_active 是否启用（停用≠归档：停用退平摊/提醒，现金支出照计）
 * @property {boolean} auto_renew 是否自动续费（默认 false；自动续费也要用户确认后才计入现金支出）
 * @property {boolean} show_in_calendar 是否在日历中显示
 * @property {number} sort 分类内排序值（拖拽排序落盘字段）
 * @property {string} created_at 创建时间 ISO
 * @property {boolean} archived 是否已归档（独立标记，不影响 is_active）
 * @property {string|null} archived_at 归档时间；日期型字符串（参与日期校验）
 * @property {'auto'|'manual'|null} archived_via 归档来源
 * @property {string|null} auto_archived_for 已为哪个续费日期自动归档过（防同一日期重复触发）
 * @property {boolean} [ledger_seeded] 账本上线时 legacy 行已播种标记（防重播）
 * @property {string|null} deleted_at 回收站标记：删除日期（null=未删除）。带此标记的订阅退出一切列表/统计/提醒，
 *   仅回收站页签与只读详情页可见；满 30 天自动彻底删除。恢复=清此标记（archived 等状态原样保留）
 * @property {number|null} [amount_in_base] 派生字段（不存储）：出参时按当前汇率换算的基准币金额
 */

/**
 * 付款流水记录（store.state.payments 的元素；同步 kind='payments'；现金口径的唯一数据源）
 * @typedef {Object} Payment
 * @property {number|string} id 同 Subscription 的双形状约定
 * @property {number|string|null} subscription_id 所属订阅；订阅删除后付款默认保留为孤儿行，此时为 null
 * @property {string} name_snapshot 付款时的订阅名快照（孤儿行靠它显示，后改名不影响）
 * @property {?string} plan_snapshot 付款时的套餐快照（同名商家靠它区分具体订阅，老行无此字段时回退现行套餐）
 * @property {string} paid_date 付款日期
 * @property {number} amount 金额（原币）；refund 为负数，冲减支出
 * @property {string} currency 币种代码
 * @property {number|null} amount_in_base 付款时点的基准币金额快照（现金求和用它，不随汇率变动）
 * @property {'initial'|'premium'|'remaining'|'one_time'|'renewal'|'backfill'|'refund'|'legacy'} type
 *   initial 新建周期订阅自动记的首期整笔（无溢价或折价净额，显示「全部金额」）| premium 溢价行（溢价>0 时与
 *   remaining 成对出现）| remaining 剩余价值行 | one_time 买断 | renewal 确认续费 | backfill 手工补计 |
 *   refund 回款（退款/转卖，负数） | legacy 账本上线时播种的历史行（每老订阅至多两行）
 * @property {string|null} group_id 绑定组标记：新建时拆出的 premium+remaining 两行共用同一值（如 'init-<订阅id>'），
 *   列表里相邻成组、删一笔时询问另一笔；其余行为 null
 * @property {string|null} operation_id 幂等键（防重复记账）；手工行可为 null
 * @property {string|null} note 备注
 * @property {string} created_at 创建时间 ISO
 * @property {string|null} deleted_at 回收站标记：仅当订阅删除时勾了「连同付款流水删除」才随订阅一起置为删除日期；
 *   带此标记的流水不计入现金支出、不出现在流水列表；订阅恢复时一并清除，彻底删除时随订阅一并硬删
 */

/**
 * 分类（store.state.categories；同步 kind='categories'）
 * @typedef {Object} Category
 * @property {number|string} id 双形状约定同 Subscription
 * @property {string} name
 * @property {string} [icon]
 * @property {string} [color]
 * @property {number} [sort]
 * @property {boolean} [is_system] 系统预置分类（同步合并时按名对齐认领）
 */

/**
 * 支付方式（store.state.payment_methods；同步 kind='payment-methods'）
 * @typedef {Object} PaymentMethod
 * @property {number|string} id
 * @property {string} name
 * @property {string} [icon]
 * @property {boolean} [is_system]
 */

/**
 * 套餐组合（store.state.bundles；同步 kind='bundles'）
 * @typedef {Object} Bundle
 * @property {number|string} id
 * @property {string} name
 * @property {string} [note]
 */

/**
 * 币种（store.state.currencies；以 code 为身份，无 id）
 * @typedef {Object} Currency
 * @property {string} code 币种代码（大写字母/数字 2–8 位）
 * @property {string} name
 * @property {string} [symbol]
 * @property {boolean} is_custom 是否用户自定义（自定义币种带手动汇率，存于 state.rates）
 */

/**
 * 用户与偏好（store.state.user；同步层拆为 kind='preferences' 的偏好记录）
 * @typedef {Object} UserProfile
 * @property {number} id
 * @property {string} username
 * @property {string} email
 * @property {boolean} is_admin Workers 单账号版恒为账号本人语义；管理员整站备份卡依赖它，Workers 后端不下发
 * @property {'zh'|'en'|'ru'} locale
 * @property {string} theme 'light' | 'dark' | 'auto' 等主题键
 * @property {string} base_currency 基准币种代码
 * @property {number|null} monthly_budget 月度预算（平摊口径）
 * @property {Array<number|string>} category_order 分类排序：网页层存数字编号，同步偏好记录里存 UUID（desktop.js 转换）
 * @property {Object} notify_settings 通知偏好（quiet_start/quiet_end/digest_enabled/digest_weekday/digest_frequency 等）
 * @property {boolean} totp_enabled
 * @property {string} [archive_notice_dismissed_at] 归档提示横幅已读时间（PATCH /api/me 白名单字段之一）
 */

/**
 * store 的完整状态（createPreviewStore 的 state；桌面端在 Worker 内以同一形状重建）
 * @typedef {Object} StoreState
 * @property {UserProfile} user
 * @property {Category[]} categories
 * @property {PaymentMethod[]} payment_methods
 * @property {Currency[]} currencies
 * @property {Object<string, number>} rates 汇率表：币种 -> 相对基准的汇率
 * @property {string|null} rates_updated_at
 * @property {Bundle[]} bundles
 * @property {Object} config 通知渠道配置（14 个渠道）
 * @property {Array<Object>} logs 操作日志（内容文案为记录数据，非界面文案）
 * @property {Array<Object>} notifications 通知记录
 * @property {Subscription[]} subscriptions
 * @property {Payment[]} payments
 */

/**
 * 同步记录信封（服务器 changes 表一行 / 引擎 sync.records 的值；current_records 视图取每 id 最新版）
 * @typedef {Object} SyncRecord
 * @property {string} id 记录 UUID（所有层同一身份，与本地数字编号靠映射对应）
 * @property {'categories'|'payment-methods'|'bundles'|'currencies'|'subscriptions'|'payments'|'preferences'} kind
 * @property {Object|null} data 记录本体 JSON（订阅/付款即上面的形状，但 id 为 UUID）
 * @property {number} version 该记录的版本号（每次变更 +1，冲突判定用）
 * @property {boolean} deleted 是否为删除墓碑（缺席≠删除：只有墓碑行才表示删除）
 * @property {number} [seq] 服务器全局自增序号（拉取游标的依据；仅服务器端有）
 */

/**
 * 待推送操作（sync.pending 的值）
 * @typedef {Object} SyncPendingOp
 * @property {string} op_id 操作 UUID（幂等）
 * @property {string} id 记录 UUID
 * @property {string} kind 同 SyncRecord.kind
 * @property {Object|null} data
 * @property {boolean} deleted
 * @property {number} base_version 基于的服务器版本（0=新建）
 */

/**
 * 同步引擎状态（sync 文档整体，随本地加密文档原子保存）
 * @typedef {Object} SyncState
 * @property {string} device_id 本设备 UUID
 * @property {string|null} epoch 服务器资料库纪元；与服务器不一致=库被重建，必须走 RESET_REQUIRED 复核
 * @property {number} cursor 已拉取到的服务器 seq
 * @property {Object<string, SyncRecord>} records 已知的服务器记录（按 id）
 * @property {Object<string, SyncPendingOp>} pending 待推送操作（按 id）
 * @property {Object<string, {local: SyncPendingOp, server: SyncRecord}>} conflicts 冲突（本地待推送与服务器新版不一致）
 * @property {boolean} enabled 是否已连接同步
 * @property {string|null} last_success 上次成功同步时间 ISO
 */

/**
 * 应用层加密备份信封（backup-crypto.js；格式 encrypted-v2，兼容 full-v1 / preview-v1 解密）
 * @typedef {Object} BackupEnvelope
 * @property {'encrypted-v2'} format
 * @property {number} iterations PBKDF2-SHA256 迭代次数（写进信封；解密校验 1..2,000,000）
 * @property {string} salt base64
 * @property {string} iv base64
 * @property {string} ciphertext base64（AES-GCM-256，additionalData=format）
 */

/**
 * 明文备份文件形状（手动导出/导入；导入时分类/支付方式/套餐按名对齐，订阅逐条追加并按四项全同去重）
 * @typedef {Object} AppBackup
 * @property {'EasySub'} app
 * @property {number} export_version
 * @property {string} exported_at
 * @property {Subscription[]} subscriptions
 * @property {Category[]} [categories]
 * @property {PaymentMethod[]} [payment_methods]
 * @property {Bundle[]} [bundles]
 * @property {Currency[]} [currencies]
 * @property {Payment[]} [payments]
 */

export {}
