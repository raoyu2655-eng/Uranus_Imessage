# U Codex V2 隔离试跑

仅用于安装过 codex://local 网页授权补丁的 U 服务器。Node 24。无需无岸、API Key 或网关。执行 bash trial.sh 会以 uranus-ai 用户复制现有 U 的三个源文件到私有临时目录，复用原 makePrompt 和 CodexRPC，给 chatRaw 的副本添加 codex://v2 分支，检查完整 llm 副本语法，再运行提取的本地分支。模拟 CLI 不连接模型，退出清理副本。node --test adapter.test.mjs 可独立运行。

bash trial.sh --live 需要明确确认，调用两次 gpt-6.3-astra medium，使用系统用户默认 CLI 和登录环境，若服务自定义 CODEX_HOME 或 PATH，可能与线上不同。只传合成短文本，可能消耗账号额度。不要在此目录存放任何凭据。只读沙箱不等于禁用所有工具，试跑不使用私人消息。未进行生产安装、重启或切换。此目录不能直接覆盖 server/src。

首轮建立进程，清理成功后可空闲保留 120 秒。每轮独立临时线程，全量重用 U 原有提示词，不按模型名猜角色。reused 仅表示进程复用。命中率使用单轮 tokenUsage.last，不以累计数补缺。仅明确 final_answer 的增量向 U 转发，未标注阶段时等待最终正文。暂不提供持久会话、原生工具或多模态。模拟数字仅用于验证解析。

bash trial.sh --compare 仅在 yes 后执行 4 次真实调用，顺序 local、v2、v2、local。相同合成短文本、固定模型及推理强度，复用同一临时工作目录。校验的是 U 生成的字符串，CLI 和 App Server 内部指令可能不同。按顺序查看原版 [Codex Usage] 和新版 [U V2]，缓存可能跨轮预热。仅用于排查输入波动，不能推算真实长对话命中率。输出异常即停止，不自动重试。
