---
title: 工作日志 · 用 LumenHUD 搭起示例站
description: 克隆框架、修改站点配置、本地预览并准备部署的记录。
pubDate: 2026-01-03T21:30:00+08:00
category: 日常记录
tags: [博客, Astro, 示例]
mood: "🙂"
hours: 2
sample: true
---

> 🧪 **示例日志**：这是一篇示例工作日志，可以删除或改写成你自己的记录。

## 今日完成

- [x] 克隆 LumenHUD 框架并安装依赖
- [x] 在 `src/data/site.json` 里修改站点名、作者和简介
- [x] 接入 Pagefind 全文搜索（构建时自动生成）

## 遇到的问题

本地预览时公式没有渲染，原因是改了 Markdown 之后没有重启开发服务器。解决办法：

```bash
npm run dev
```

## 明日计划

1. 写第一篇 FASTQ 学习笔记
2. 按 README 配置 GitHub Pages 或 Vercel 部署
