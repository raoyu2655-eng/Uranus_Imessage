# U Codex V2 隔离试跑

仅用于安装过 codex://local 网页授权补丁的 U 服务器。Node 24。无需无岸、API Key 或网关。执行 bash trial.sh 会以 uranus-ai 用户复制现有 U 的三个源文件到私有临时目录，复用原 makePrompt 和 CodexRPC，给 chatRaw 的副本添加 codex://v2 分支，检查完整 llm 副本语法，再运行提取的本地分支。模拟 CLI 不连接模型，退出清理副本。node --test adapter.test.mjs 可独立运行。

bash trial.sh --live 需要明确确认，调用两次 gpt-6.3-astra medium，使用系统用户默认 CLI 和登录环境，若服务自定义 CODEX_HOME 或 PATH，可能与线上不同。只传合成短文本，可能消耗账号额度。不要在此目录存放任何凭据。只读沙箱不等于禁用所有工具，试跑不使用私人消息。未进行生产安装、重启或切换。此目录不能直接覆盖 server/src。

首轮建立进程，清理成功后可空闲保留 120 秒。每轮独立临时线程，全量重用 U 原有提示词，不按模型名猜角色。reused 仅表示进程复用。命中率使用单轮 tokenUsage.last，不以累计数补缺。仅明确 final_answer 的增量向 U 转发，未标注阶段时等待最终正文。暂不提供持久会话、原生工具或多模态。模拟数字仅用于验证解析。

bash trial.sh --compare 仅在 yes 后执行 4 次真实调用，顺序 local、v2、v2、local。相同合成短文本、固定模型及推理强度，复用同一临时工作目录。校验的是 U 生成的字符串，CLI 和 App Server 内部指令可能不同。按顺序查看原版 [Codex Usage] 和新版 [U V2]，缓存可能跨轮预热。仅用于排查输入波动，不能推算真实长对话命中率。输出异常即停止，不自动重试。

bash trial.sh --matrix 为可选对照。确认后只通过 V2 发送四次同样的合成短文本。前两次使用现有工具配置覆盖，后两次省略这些覆盖，每组独立启动进程后复用一次，每轮创建隔离线程。均保留只读沙箱和 never 审批策略。只读不等于工具不可用。未修改原版和默认 V2 设置。uncached 是输入减缓存数量，不代表计费或套餐扣减。固定顺序下时间、预热与后端路由仍会影响结果。

bash trial.sh --pair 是隔离的双轮实验，不接收 U 实际聊天。使用默认工具配置、只读沙箱和同一临时线程，第一轮用 U makePrompt 包装合成资料和随机标签，第二轮只追问标签。matched 表示回复匹配，sentBytes 是客户端发送的正文长度，input 仍可能包含历史。cached 只读取上游报告。没有计数时不推算。测试结束销毁进程。生产适配需要独立的角色、会话和上下文版本管理，切勿在不同角色间共享实验线程。

默认 bash trial.sh 还会用模拟 CLI 运行 codex://v2-session 分支。仅在试跑中显式传入 trialScope.account、role、chat，可选 revision。缺少标识时拒绝复用。每个作用域独立临时线程，空闲两分钟释放，最多三个进程。同一作用域并发会拒绝。仅当完整历史（含上次助手正文）逐字匹配、仅追加了一条用户文本且模型、推理强度和版本未变时发送增量。时间注入、历史裁剪、回复改写均可能令其重建。未接入线上身份来源，未修改生产 U。模拟用量不代表真实命中率。

模拟检查从本机 U 的 prompt.js 副本提取 mergeAdjacent，使用合成消息拼接历史标签。只在历史尾部新增一条用户消息且历史前后内容不变时增量发送。prefix-changed、suffix-changed、history-changed 表示重建范围，不记录原文。无法识别标记时完整重建。scopeFromMeta 仅供实验，真实入口尚未接线。动态时间和记忆更新仍会重建。

默认模拟另复制 prompt.js、imessage.js，在临时目录生成预览源码并做语法检查。不会启动 iMessage 或修改线上服务。实验仅捕获提醒宏 st.now 与 memoryBlock 的渲染结果。只允许唯一的格式块时钟和无内嵌标签的纯文本记忆块按行追加，其他更新、删除和模板变动回退到全量。增量是向模型发送更新说明，无法从既有线程物理擦除旧时钟。当前未接真实账号变化和登录生命周期，不可直接部署。可选 bash trial.sh --dynamic 通过试跑版 chatRaw 发两次合成消息，检查第二轮是否延续且输出最新时间及两项随机值；不读取私人对话。需结合 continued 和 matched 判断，单看回复无法排除全量重建。

## 网页模式开关（隔离预览）

执行 bash trial.sh --web，用 uranus-ai 身份读取 U 源码副本并在临时目录生成预览，退出删除。若服务器有 esbuild，会编译带网页授权补丁的 API 面板 JSX，并模拟切换两个按钮；无编译器时明确显示 SKIP。不会启动网页、写入生产文件、保存设置或调用真实模型。

服务商设置只在 codex://local 地址显示开关。默认原版，保存选项为 codexSessionV2 布尔值。保留原有登录、模型列表和连接测试。实验仅为具备用户、角色、会话标识的 iMessage 主请求注册线程。角色过滤不代表完成登录用户切换管理。临时预览不支持生产热切换；待验证登录变化清理、权限及默认工具活动限制后再考虑上线。

## 可选安装到 U（实验版）

仅限 /opt/uranus-ai/app 现有本地 Codex 授权版、uranus-ai 系统用户和同名 systemd 服务。Node 24、Python 3 和已安装的 Vite 工作区依赖。使用默认健康端口 8787，如有差异请在命令前指定 U_HEALTH_PORT。无岸不参与。
 
- bash deploy.sh --check 只在临时目录准备 U 副本并构建，不重启。不会下载依赖。
- bash deploy.sh --apply 需要输入 yes。先构建再备份，替换涉及的源码和 client/dist，重启 U。健康检查失败尝试恢复并重启。请避开正在收发消息的时段。
- bash deploy.sh --rollback 会恢复安装前的代码和网页文件并重启 U。备份位于日志显示的 .u-codex-v2-backup 目录。若有其他人改过被替换的文件，脚本停止，保留手工修改。此操作不回滚用户数据和登录状态。后续更新 U 前先回退，避免覆盖本地补丁。

安装后在本地 Codex 服务商设置中选择 V2 并保存，页面上的开关影响该服务商下符合条件的 iMessage 主会话。原版仍可切回。没有身份信息或后台任务沿用旧路径。登录、退出或保存配置会清理所有 V2 线程，可能取消进行中的 V2 请求。不支持同时在外部更换 CLI 账号。空闲约 120 秒释放。部署版保留只读沙箱并关闭 shell_tool、multi_agent 和 web_search；不保证关闭外部 MCP，请只使用你信任的账号和工具配置。默认工具实验的命中率不能代表安装版。U 既有文本标记协议、完整回复交付和回退线路保持不变。日志 [U session] 可看 continued 和 reason，[U V2] 可看单轮用量。仅身份完整、模板可识别、历史逐字匹配且动态部分满足限制的对话会增量续聊。真实长对话仍需验证。

健康检查端口按 U_HEALTH_PORT、当前 systemd 实例的 U 控制台启动行、U 进程的 PORT、默认 8787 的顺序选择。请求仅发送到本机 /api/health，输出端口、来源和状态，不输出环境变量、日志内容或响应正文。确认目标为 uranus-imessage 且 ok 为 true 后才允许安装。

## 已安装 V2 的变化诊断

对已安装原始 V2 会话模块的服务器，用 bash deploy.sh --diagnose 单独更新 sessions.mjs 并重启。bash deploy.sh --undo-diagnose 仅撤销诊断。已有完整备份及 --rollback 保留。不会变更续聊条件。仅在相同作用域的有效线程因内容变化需要重建时，输出 [U diff]。prefix/suffix 的 first 表示首个变化的分块序号，history 的 first 是历史消息序号，不是 Token 位置。groups 是预定义的标签分类，other 为未分类，结构不一致时可能覆盖变化区间内的其他块。digitsOnly 仅表示统一数字后文本匹配，不能判定时间戳。clock 与 memory 表示渲染来源是否存在及是否被识别。日志不含正文、角色 ID、自定义标签名或指纹。上游真实缓存由 [U V2] 单独报告。

### 更新已安装诊断版的 U
在 773139f 的诊断版上运行 `bash deploy.sh --refresh`，撤销本次更新用 `bash deploy.sh --undo-refresh`。两者均重启 U。保留工具限制、完整重建和原来的回滚入口。
同一账号、角色、聊天和设置下，旧线程成功退订后允许复用进程开新临时线程。退订失败先换进程，不重试已发送的生成请求。reused 表示进程复用，continued 表示沿用上下文，cached 取模型上报值。setupMs 包含退订及启动，elapsedMs 包含生成。
history.shift 是两边历史条数之差，aligned 表示按末尾对齐后完全相同的条数，overlap 为比较条数。不能据此判定删改原因。parts 最多展示 8 处差异，不输出正文。

### U 在线文字聊天的可选窗口更新

适用于安装过 --refresh 的实例。原版和其他服务不变。运行 bash deploy.sh --window-check 可只检查本机源码。bash deploy.sh --window 会先做同样检查，输入 yes 后替换 U 的 prompt.js、imessage.js 和会话模块并重启。撤销用 bash deploy.sh --undo-window。已有 V2 全量回滚仍可用。

只处理已开启 V2 的普通在线对话。核对上次落盘、当前存档、裁剪前历史、预设、深度条目、记忆源、固定前缀和非动态尾部的摘要。旧线程最多续用两轮。正常自动裁剪最多两条，允许同一记忆数据源重新选择非空召回结果。发生滚动时重新发送当前历史窗口和尾部，超过 64 KiB 或无节省就开新线程。只在当前进程中保留校验摘要，诊断不打印原文和摘要。

注意：模型依靠指令忽略已滚出窗口的历史和旧召回，它们在旧线程中仍可见，不能保证完全遗忘。需要严格隔离时不要启用。检测到手动删改、来源改变、无法验证落盘、重生成或超限时重建。仅在临时线程内有效，默认空闲 120 秒会释放。此功能不能保证缓存命中或节约订阅额度。

查看 [U session] 的 continued、reason、window 和 sentBytes。window-update 表示发送最新窗口，window-reset 后的 window 显示重建原因。实际命中请看 [U V2] 的 cached 和 hit。reused 只说明复用进程。

### 已安装窗口版的注入校验修复

从 6d0806b 的 --window 版本运行 bash deploy.sh --window-fix。先从已校验的原始备份在临时目录构建，确认后重启一次。仅检查用 --window-fix-check，撤销本次修复用 --undo-window-fix，直接退回严格版用 --undo-window。

added 是消息生成后额外插入的手机摘要和 MCP 系统消息数（0 至 2）。只在验证副本中剔除这些已核对来源的插入项，实际发送内容不变。任何一个插入项的内容变化都以 phone-or-tools 重建。首轮若出现 proof 字段，说明该轮缺少继续所需的校验信息，无需专门发第二条。检查不输出工具内容、记忆或存档。

### 记忆校验更新

从 854d507 已部署的 --window-fix 版本执行 bash deploy.sh --memory。仅在临时目录检查用 --memory-check，撤销本次更新用 --undo-memory。安装和撤销都要重启 U。只替换后端代码，不写记忆数据。

同一数据源中，允许召回选择变化、召回从空变非空或反向切换，以及逐条校验旧记录完全相同后的末尾追加。近期记忆仅在库有对应追加且旧行保持不变时允许追加。备忘录、日记变化，原有记忆删除、改动或重排，检索抛错仍重建。旧召回和已滚出的上下文仍可在临时线程中被模型看到，最多续用两轮。需要强隔离时用 --undo-window 恢复严格模式。

观察 [U session] 的 memoryChanges 和 blocks。前者记录变动类型，后者列出窗口校验中同时发现的阻碍。未取得完整校验信息时看 proof。tailBytes 是候选更新大小，sentBytes 才是实际发送大小。没有日志内容会包含记忆正文或哈希。

### V2 错误定位

已安装窗口模式可运行 bash deploy.sh --errors-check，在临时目录用合成请求检查当前后端代码，不调用模型。用 --errors 安装诊断并重启，用 --undo-errors 撤销。撤销其他窗口补丁前先撤销此诊断。

[U error] 只显示阶段、尝试次数、预定请求大小、耗时和受限错误类别。attempts 代表调用 turn/start 的尝试数，不能推算扣费。failure 来自结束事件，lastError 可能是上游曾经重试的错误。hint 仅是关键词分类。只有 [U catch] 时也可能是回复交付阶段异常。诊断不会重新提交失败的请求，U 原有副 API 策略不变。

### 修复示例对话前的注入位置校验

已安装旧记忆更新的实例运行 bash deploy.sh --placement。可保留 --errors。只检查用 --placement-check，撤销本次更改用 --undo-placement。预检在临时副本中测试真实安装的模块，不发送模型请求。

工具说明和手机摘要的插入位置由 U 的第一条非 system 消息决定。先在完整数组里核对位置与内容。位于历史标签前的注入仍参与前缀校验，位于历史内的注入只在校验副本中剔除。跨标签、移位、内容异常仍拒绝沿用线程。不会更改实际提示词或重排消息。

### 已安装 placement 的存档与尾部更新

先用 `bash deploy.sh --continuity-check` 离线预检，`bash deploy.sh --continuity` 安装并重启 U，`bash deploy.sh --undo-continuity` 还原本次模块。安装前需要已有 placement。安装后旧轮次和旧召回仍可能留在同一临时线程中，最多沿用两轮。没有更改存档写入、聊天裁剪或模型上下文上限。

仅预测 appendTurn 的旧回复标签清理和 2000 条上限裁剪，严格验证结果及下轮读取的原始存档。save 表示上轮的校验结果，exact、clean、trim、trim-clean 为已验证，no-hook 代表未收到保存回调，其余为失败分项。大于 64 KiB 的刷新最多 128 KiB 且不超过完整请求的三分之一。historyBytes 和 suffixBytes 分别计算历史和尾部 JSON 大小，另有更新指令开销。实际命中量看 U V2 的 cached。

### 已安装 continuity 的 60 分钟空闲保留与动态续用

在本目录运行 `bash deploy.sh --budget-check` 只预检，`bash deploy.sh --budget` 预检、确认、安装并重启 U。撤销本次补丁用 `bash deploy.sh --undo-budget`。适用于已安装 continuity 的 U，保留原有身份、归档和前后缀校验。预检只用本地模拟 RPC。

成功回复后空闲计时重置，60 分钟后释放本地工作进程。断线、登出、配置变更或池淘汰仍会提前结束会话。不发送保活请求，不保证上游缓存寿命。临时线程可能更久保留自动裁剪前的对话和旧召回。

U V2 中 modelContextWindow 取自当前轮事件。U session 的 gapMs 为上轮成功到本轮决策的间隔。expiredBy 区分 idle-timeout 和 disconnected。budget.mode 为 dynamic 时用上轮 last 输入加输出估计已占用量，按本线程大增量观测到的最高 token/字节比（最低 0.4）乘 1.25，额外留 2048 及至少 16384 或容量 5% 的空间。剩余估计不足时 context-budget 重建，观察到压缩时也重建。估算可能有误，不能保证不超限。缺失必要字段时 fallback 最多续两轮。若上游未返回命中量，日志保持空值。

### 滚动窗口增量试用

已装 continuity 或 budget 的实例可直接执行 `bash deploy.sh --delta`，自带预检并在确认后重启 U。单独预检 `bash deploy.sh --delta-check` 不重启、不调用模型。撤销用 `bash deploy.sh --undo-delta`，恢复安装前的模块。尚未安装 budget 时会一并启用其 60 分钟空闲与动态容量逻辑。

先执行原有窗口校验。仅在可续用且增量更小时，按哈希核对旧消息、系统条目和后置内容，发送裁剪条数、必要的修正、系统条目位置、变化的记忆或时间、新消息。仅在后置结构一致且变化范围唯一时局部替换，无法定位时重发完整后置内容。累计裁剪达到一个当前对话窗口时重新提供整段窗口。旧线程内容不会物理删除，模型可能仍引用旧内容或误解位置，需观察回复质量。手动编辑存档仍重建。日志不包含消息内容。

U session 中 updates 为 delta 时，tailBytes 为原窗口更新大小，sentBytes 为实际发给 CLI 的提示字节数，delta.savedBytes 是差值。新线程、普通追加、整段刷新均可能没有 delta 字段。字节数不代表 token 或套餐用量。U V2 的 input 和 cached 是上游用量，注意同时检查模型是否遵循最新对话与记忆。

### 麦当劳菜单前置提示更新

已安装 delta 时可运行 `bash deploy.sh --menu-check` 只预检，`bash deploy.sh --menu` 备份、安装并重启，`bash deploy.sh --undo-menu` 恢复到本次更新前。只更新 Codex V2 模块和 prompt.js 的渲染记录，不改下单执行逻辑。

仅接受由渲染器记录、在历史前的消息格式与功能中唯一匹配的麦当劳点单块。完整与简短提示变化时带上最新完整块，旧菜单可能仍在临时线程中。识别到待确认订单提示、已完成提示、重复标签或其他前缀发生变化时不放宽原校验。存档、记忆和容量检查仍生效。U session 的 menu 记录切换类型和更新字节数，不记录菜单或订单正文。预检输出仅为模拟请求的传输大小。

### 近期记忆滚动过期

已安装 menu 后，运行 `bash deploy.sh --recent-check` 只预检，`bash deploy.sh --recent` 预检、确认、备份并重启 U。运行 `bash deploy.sh --undo-recent` 撤销本次更新。

只有原始记忆列表逐条一致、近期筛选天数相同、时间向前且新列表恰好等于过滤掉越过时间边界的旧条目时，才允许 recent-removed 改为 recent-expired。保留其他阻断条件。校验用的时间戳和哈希不写日志。仅当近期记忆标签唯一且其外内容完全匹配时单独替换这一段，否则发送最新记忆块或后置内容。临时线程中的旧文字仍可能被模型看到。没有更改记忆库或原始检索逻辑。

### 备忘录和日记更新

已装 menu 或 recent 的实例直接运行 `bash deploy.sh --notes`，安装时会先做离线预检、确认、备份并重启 U。只预检用 `bash deploy.sh --notes-check`。用 `bash deploy.sh --undo-notes` 还原本次更新前的代码，包括 memory.js。没有 recent 的安装会一并启用该功能。使用本版脚本回滚，避免旧工具漏掉新增的记忆模块备份。

U 原有的生成路径写入成功后，在当前进程内保留最近 256 次写入的摘要，用于核对来源。不会额外生成总结或日记。不记录正文到诊断日志。自动重写备忘录会核对从旧内容到当前内容的完整写入链。日记新增需匹配生成文件和内容，跨日移出时核对原文件仍存在且未变化。手动改写、删除、未知来源或无法验证时保留线程重建。离开注入范围的旧内容仍可能在模型临时线程中可见。

检查 U session 的 memoryChanges。memo-auto 表示生成器重写备忘录，diary-new 表示新增日记，diary-expired 表示跨日移出，diary-roll 表示同时新增和移出。默认标签唯一且外层一致时只更新有变动的子区块。自定义格式、标签缺失或结构变化时可回退到完整记忆块、后置内容或新线程。示例测试仅衡量合成提示字节数，不能预测上游缓存命中率。

### 512K 独立实验，GPT-6.3 Astra

在已装 U V2 的主机运行 `bash window512.sh --check` 验证导入，`bash window512.sh --probe` 查询账号和额度，`bash window512.sh --live` 逐步确认真实请求。只在临时 thread/start 传 model_context_window=512000，不改配置文件或生产进程。复用 U 的 CLI 登录环境，不读取聊天或世界书。每个阶段均使用新的临时线程，不测缓存。真实请求消耗额度，脚本不自动重发，CLI 自身可能重试。

第一步用合成短请求验证 modelContextWindow，REPORTED_ONLY 仅说明报告值增加。未达到 315000 就不继续。第二步预计约 29 万输入，必须在单次上报 input 超过 258400 且首中尾标签均正确、未观察到压缩时才判为超过旧窗口。前两次报告容量都至少 480000 时，才提供可选的第三步约 45 万输入测试。ACCEPTED_AT_MEASURED_INPUT 仅证明本次实测长度，不证明整个 512000 均可用。实际输入长度依分词和 CLI 开销而定。模型不符、缺少用量、额度耗尽或失败会停止。日志不含标签、原始回答或登录信息。
