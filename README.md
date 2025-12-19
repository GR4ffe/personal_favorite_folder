# 个人知识库管理系统

一个单用户、本地运行的收藏与笔记管理器。后端使用 Flask + SQLite，前端采用原生 HTML/CSS/JS，提供深/浅色主题、网格/列表视图、搜索过滤、批量操作、导出以及基础 PWA 支持。

## 功能
- 添加 / 编辑 / 删除网站或笔记，支持标签、收藏标记
- 搜索标题/内容/标签，按类型、收藏、标签过滤；网格和列表视图切换
- 标签管理与批量操作（删除、加标签、切换收藏）
- 导出 JSON / CSV（含元数据与标签）
- 离线缓存（Service Worker）与快捷键支持（`/` 聚焦搜索，`Ctrl+S` 保存，`Esc` 关闭弹窗）

## 运行方式
1. 安装依赖（建议虚拟环境）：
   ```powershell
   python -m venv .venv
   .venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```
2. 启动服务：
   ```powershell
   python app.py
   ```
3. 打开浏览器访问 http://127.0.0.1:5000

> 数据库存放在用户主目录下 `~/.personal_kb/data.db`（可通过环境变量 `PERSONAL_KB_DATA_DIR` 覆盖）。首次运行会自动创建。

## API 摘要
- `GET /api/items` 查询，支持 `q`、`type`、`favorite`、`tag_id`（可多值）
- `POST /api/items` 创建（字段：title, type [website|note], url, content, is_favorite, tags）
- `GET /api/items/<id>` / `PUT /api/items/<id>` / `DELETE /api/items/<id>`
- `GET /api/tags` / `POST /api/tags`
- `GET /api/export?format=json|csv`

## 前端提示
- 点击“＋ 添加”或右下悬浮按钮可新增；双击卡片：网站直接打开，笔记进入编辑
- 勾选卡片左上角进入批量模式，可批量删除、加标签、切换收藏
- 深浅色、视图模式和最近搜索会记忆在本地存储

## 开发说明
- 后端：`app.py`（Flask + SQLAlchemy，SQLite 文件自动创建）
- 前端：`static/index.html`, `static/styles.css`, `static/app.js`
- PWA：`static/manifest.json`, `static/service-worker.js`

欢迎按需扩展：如书签导入、自动抓取网页标题描述、统计面板、标签云等。
