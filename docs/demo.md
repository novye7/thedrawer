# 互动演示站

[thedrawer.iiiwonder.me](https://thedrawer.iiiwonder.me) 用两幅蓝晒展示同一枝蕨的不同构图。访客可体验提问、选择构图、查看参考资料、下载作品、浏览版本和收藏。演示回答和作品随站点一起打包，状态存于当前标签页的 sessionStorage。

```sh
npm ci
npm run build:demo
npx vite preview --mode demo --outDir dist-demo
```

将 **dist-demo/** 的内容上传至静态站点目录，允许 `/` 和 `/board` 访问 `index.html`。构建只包含前端、演示作品、字体子集及许可。线上使用的 [Caddy 站点配置](../deploy/demo.Caddyfile) 可作为示例，部署到其他主机时请替换域名和目录。哈希资源可以长期缓存。

## 让 Caddy 重启后加载站点

示例使用 `/etc/caddy/Caddyfile` 启动 Caddy。把 `deploy/demo.Caddyfile` 上传至服务器后，在该文件所在目录运行下列命令。配置中 `root` 指向已上传的静态站目录。

```sh
sudo install -m 644 demo.Caddyfile /etc/caddy/thedrawer-public.Caddyfile
grep -Fxq 'import /etc/caddy/thedrawer-public.Caddyfile' /etc/caddy/Caddyfile || echo 'import /etc/caddy/thedrawer-public.Caddyfile' | sudo tee -a /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

本地绘图室使用 `npm run build` 构建到 `dist/`，由 `npm start` 提供对应 API。公开演示站可以独立部署到只提供静态文件的主机。
