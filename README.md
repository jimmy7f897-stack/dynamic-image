# 微信动态图片系统

这是一个移动端网页：管理员登录后上传图片、添加底部文字并保存，生成固定分享链接。访客通过原版微信打开链接，无需注册；后续保存新版本时，原分享链接可继续使用。

## 技术
- Vite + React
- Supabase Auth / Database / Private Storage
- Supabase Edge Function 为访客签发短时图片 URL

## 安全说明
- 不要把 Supabase service_role key 写入前端或提交到 GitHub。
- 前端只使用 anon/publishable key。
- 图片桶保持 private。
- 分享 token 只保存 SHA-256 哈希。

## 尚需部署
1. 在部署平台设置 `VITE_SUPABASE_URL` 和 `VITE_SUPABASE_ANON_KEY`。
2. 将 `supabase/functions/dynamic-image-view` 部署为 Supabase Edge Function。
3. 在该 Edge Function 的 Secrets 中设置 `SUPABASE_SERVICE_ROLE_KEY`（仅服务端）。
4. 部署 Vite 静态站点，并配置 SPA fallback。

注意：当前第一版包含登录、图片上传、底部文字叠加、保存记录和分享链接生成。正式上线前仍需部署访客查看 Edge Function，并完成真实环境测试。