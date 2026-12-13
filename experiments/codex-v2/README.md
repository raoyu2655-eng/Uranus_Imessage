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
