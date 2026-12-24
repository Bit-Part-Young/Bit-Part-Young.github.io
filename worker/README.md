# Homepage Stats Worker (Cloudflare Workers + D1)

极简的个人主页统计后端，使用 Cloudflare D1（SQLite）实现原子计数与访客哈希去重，避免 KV 并发写覆盖与每日 1,000 次写入上限。

## 部署步骤

1. 登录 Cloudflare：
   ```bash
   cd worker
   npx wrangler login
   ```

2. 创建 D1 数据库并初始化表结构：
   ```bash
   npx wrangler d1 create homepage-stats
   ```
   将命令输出的 `database_id` 填入 `worker/wrangler.toml` 的 `database_id` 字段，然后执行：
   ```bash
   npx wrangler d1 execute homepage-stats --remote --file=./schema.sql
   ```

3. （可选但推荐）设置用于访客去重哈希的随机盐值：
   ```bash
   npx wrangler secret put HASH_SALT
   ```

4. 部署 Worker：
   ```bash
   npx wrangler deploy
   ```
   部署完成后会得到类似 `https://bit-part-young-stats.<你的子域>.workers.dev` 的地址。

5. 将该地址填入项目根目录的 `assets/js/stats.js` 顶部的 `API_BASE` 常量即可生效。
