# SillyTavern 美化预览

手机端静态仿真壳。使用部署包中的 SillyTavern HTML、style.css 和 mobile-styles.css，保留顶栏、抽屉、聊天及弹窗模板。八层原创示例供检查聊天排版。原版后端、账号、聊天和 API 均未接入。

## 本地预览

从仓库根目录运行 `python3 -m http.server 8000`，访问 `http://localhost:8000/`。主题从「用户设置 → 导入主题 JSON」导入，脚本从「扩展 → 酒馆助手 → 导入脚本 JSON」导入。在弹出的窗口里选择对应文件。

本机导入保存在当前浏览器。用户设置的「美化版本」可恢复原版、固定历史版本或重新跟随最新发布。处于「跟随最新发布」时，每次刷新只读取一次清单，再加载所需文件，无轮询。GitHub Pages 有独立部署时间，先等部署成功再刷新。清单和文件请求都带缓存失效标记。暂时获取失败时可使用同一选择上次加载成功的副本。

## 发布新版

1. 用唯一版本号保存获准公开的 JSON 到 `themes/<版本>.json` 和 `scripts/<版本>.json`。内容可以引用既有文件，某一项为空时填写 `null`。
2. 新建不可变的 `releases/<版本>.json`。字段为 `schema`（固定 1）、`version`、`label`、`theme`、`scripts`。路径相对于仓库根目录。
3. 用同一份条目更新 `preview/latest.json`，并在 `history` 维护旧版本的 `version` 和 `label`。一次提交发布清单和它引用的文件，保留旧文件。
4. 发布到 GitHub Pages 的 `main / (root)` 后，用固定网址刷新，验证实际 CSS、脚本和上一个版本。若 GitHub App 提交未触发 Pages，需要检查该提交的工作流和 Pages 设置。公开仓库中的文件可被访问，只提交获准发布的素材和脚本。

仓库包含两套小型验收样本。初始 `latest` 指向 `qa-1`。可把 `releases/qa-2.json` 的字段写入 `preview/latest.json`，并将 `qa-1` 加入历史，用蓝/粉边线和可点脚本标记验证远程刷新。

## 兼容性

脚本运行在独立来源的沙箱 iframe 中。CSP 禁止连接、远程脚本、远程字体、外链图片和媒体。可通过 JSON 内嵌 data URL 素材。沙箱只提供少量 DOM 预览接口，角色、世界书、扩展、设置和聊天管理为界面演示。依赖真实酒馆数据、扩展模块、后台请求或持久写入的逻辑可能无法运行。脚本和 CSS 可以改变整个预览画面，请只导入信任的文件。

原始 DOM 和基础样式来自提供的部署包，上游为 [SillyTavern](https://github.com/SillyTavern/SillyTavern)。同仓库提供仿真壳的完整源码及 [AGPL-3.0 许可证](LICENSE)。
