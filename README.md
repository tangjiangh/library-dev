# 校园图书借阅管理系统 (Campus Library System)

> 软件过程与项目管理 实验二 · 学号 2024214383 · 作者 tangjianghua

一个完整可运行、可交互的 Web 应用，实现图书检索、借阅/归还、借阅记录跟踪与后台图书管理。

## 技术选型

| 层次 | 技术 |
|---|---|
| 前端 | 原生 HTML5 + CSS3 + JavaScript（SPA） |
| 后端 | Node.js 原生 http 模块（零运行时依赖） |
| 数据存储 | JSON 文件持久化（data/db.json） |
| 版本控制 | Git + GitHub |
| 部署 | WorkBuddy Sites 公网部署 |

## 功能模块

1. **用户模块**：注册、登录、会话管理（scrypt 密码哈希）
2. **图书模块**：馆藏列表、按书名/作者/ISBN 搜索、按分类筛选
3. **借阅模块**：借阅图书、归还图书、库存联动、逾期判定
4. **记录模块**：个人借阅记录、管理员全局借阅视图
5. **后台模块**：管理员添加/删除图书

## 本地运行

```bash
node server.js
# 访问 http://localhost:3000
```

管理员演示账号：`admin` / `admin123`

## 项目结构

```
library-dev/
├── server.js          # 后端服务与 REST API
├── public/            # 前端静态资源
│   ├── index.html
│   ├── style.css
│   └── app.js
├── data/db.json       # 数据持久化文件
├── docs/uml/          # UML 设计图（用例图/类图/状态图）
├── test/              # 冒烟测试
└── README.md
```

## 开发信息

- 学号：2024214383
- Git 用户名：tangjianghua
- 远程仓库：https://github.com/tangjiangh/library-dev
