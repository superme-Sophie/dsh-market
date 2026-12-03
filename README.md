# dsh-market

[English](#english) | [中文](#中文)

## 中文

我的 DeepSeek Harness（DSH）插件市场。仓库同时承载两样东西：

1. **市场索引 `index.json`** —— DSH「插件发现」页读取的插件目录（format 1）。
2. **插件包 `packages/*`** —— 市场里上架的 DSH 插件（bundle），直接从本仓库按提交安装。

### 把市场接入 DSH

1. 打开 DSH 网页 **插件（Plugins）** 页，启用实验区的 **自定义插件索引（Custom plugin indexes）**。
2. 切到 **发现（Discover）** 标签 → **添加索引源**，粘贴：

   ```
   https://raw.githubusercontent.com/superme-Sophie/dsh-market/main/index.json
   ```

   （若已配置，地址以 DSH 中保存的为准。）国内网络较慢可改用内容相同的加速镜像：

   ```
   https://gh-proxy.com/https://raw.githubusercontent.com/superme-Sophie/dsh-market/main/index.json
   ```

之后在「发现」页即可搜索、查看详情并安装本市场的插件。

### 加速 Git 拉取（可选）

安装插件时 DSH 会从本仓库克隆固定提交。国内网络可为 git 配置全局加速（对机器上所有 GitHub 拉取生效，推送不受影响）：

```sh
git config --global url."https://gh-proxy.com/https://github.com/".insteadOf "https://github.com/"
git config --global url."https://github.com/".pushInsteadOf "https://github.com/"
```

撤销：

```sh
git config --global --unset url."https://gh-proxy.com/https://github.com/".insteadOf
git config --global --unset url."https://github.com/".pushInsteadOf
```

### 上架一个新插件

1. 在 `packages/` 下新建目录，包含：
   - `package.json` —— 声明 `dsh.bundle.patch`（以及可选的 `dsh.client`）；
   - `cordis.patch.yml` —— bundle 补丁；
   - `locale/en.json`、`locale/zh.json` —— `meta.title` / `meta.description` / `meta.detail`；
   - `icon.svg` —— 32 KiB 内的图标；`docs/DETAIL*.md` —— 详情页文档；
   - `market.json` —— 市场分类（`category`）、标签（`labels`）和搜索关键词（`keywords`）。
2. 在 `market.config.json` 的 `categories` / `labels` 中登记用到的 id。
3. 提交后运行 `node scripts/generate-index.mjs`，它会把 `index.json` 中的版本固定到当前 HEAD 提交。
4. 提交生成的 `index.json` 并推送。DSH 重新拉取索引后即可看到新版本。

> 索引格式校验规则来自 `@deepseek-ai/dsh-plugin-market-index`（format 1）。`engines.dsh` 使用 `>=0.2.0`，预发布版本同样参与匹配。

## English

My DeepSeek Harness (DSH) plugin market. The repository hosts:

1. **The market index `index.json`** — the plugin catalog (format 1) that the DSH **Discover** tab reads.
2. **Plugin packages `packages/*`** — the DSH plugins (bundles) listed in the market, installed straight from this repository at a pinned commit.

### Connect the market to DSH

1. Open the DSH **Plugins** page and enable **Custom plugin indexes** under experimental plugins.
2. Switch to the **Discover** tab → **Add index source** and paste:

   ```
   https://raw.githubusercontent.com/superme-Sophie/dsh-market/main/index.json
   ```

   (If the source is already configured, the URL saved in DSH wins.) On slow connections, an identical accelerated mirror is available:

   ```
   https://gh-proxy.com/https://raw.githubusercontent.com/superme-Sophie/dsh-market/main/index.json
   ```

### Publish a new plugin

1. Add a directory under `packages/` with:
   - `package.json` declaring `dsh.bundle.patch` (plus optional `dsh.client`);
   - `cordis.patch.yml` — the bundle patch;
   - `locale/en.json`, `locale/zh.json` — `meta.title` / `meta.description` / `meta.detail`;
   - `icon.svg` — an icon within 32 KiB; `docs/DETAIL*.md` — the detail document;
   - `market.json` — market `category`, `labels`, and search `keywords`.
2. Register any new category/label ids in `market.config.json`.
3. Commit, then run `node scripts/generate-index.mjs` — it pins `index.json` versions to the current HEAD commit.
4. Commit the generated `index.json` and push. DSH picks the new version up on the next index fetch.

> The index format is validated by `@deepseek-ai/dsh-plugin-market-index` (format 1). `engines.dsh` is declared as `>=0.2.0`; prereleases satisfy ranges here.

## License

MIT
