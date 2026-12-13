function CodexSessionMode({ provider, updateProvider }) {
  if (provider?.url?.trim() !== "codex://local") return null;
  const active = provider.codexSessionV2 === true;
  return (
    <fieldset className="grid gap-3 rounded-xl border border-line p-4">
      <legend className="px-2 text-ui font-medium">Codex 对话模式</legend>
      <div className="grid grid-cols-2 gap-2">
        {[false, true].map((v2) => (
          <button
            type="button"
            key={String(v2)}
            aria-pressed={active === v2}
            className={"rounded-lg border px-2 py-3 text-ui " +
              (active === v2 ? "border-ink bg-ink text-paper" : "border-line text-ink-soft")}
            style={active === v2 ? {backgroundColor:"#43394c",color:"#fff"} : undefined}
            onClick={() => {
              if (active !== v2) updateProvider(provider.id, { codexSessionV2: v2 });
            }}
          >
            {v2 ? "V2 · 连续会话" : "原版 · 独立请求"}
          </button>
        ))}
      </div>
      <p className="text-meta leading-relaxed text-ink-soft" aria-live="polite">
        {active
          ? "实验模式。此服务商下的 iMessage 角色分别续聊。空闲约 2 分钟后释放。历史改写或上下文不匹配时重新发送。"
          : "每次发送完整上下文。使用现有 ChatGPT 授权。"}
      </p>
      <p className="text-meta text-ink-soft">按原流程保存生效。连接测试、后台任务及缺少会话标识的请求仍用原版。</p>
    </fieldset>
  );
}
