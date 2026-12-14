# 赛博撸猫

[打开网页，摸摸「午后」](https://mimi.su7.space/)

把鼠标停在橘猫的胡须旁边，先别动。她会凑近闻一闻，再把脸蹭过来。也可以按 **N** 直接伸手。

![午后靠过来闻指尖](docs/preview.jpg)

## 陪她玩一会儿

- 轻点前爪等她回碰，沿着肩背慢慢摸，看她会不会踩奶。
- 按 **Z** 陪她打盹，点「轻唤」或碰一下鼻尖叫醒她。
- 按 **1–5** 切换全身、侧面、背面、俯视和看脸。拖动空处环看，滚轮缩放。
- 点右上角的声音按钮开启呼噜声，按 **?** 查看玩法。

想摸别的动物，或者想见某个品种？打开右上角的「许愿池」，给喜欢的候选投票，也可以写下新愿望。新提交的名字经确认后公开。一台浏览器可以投给多个候选，每个候选一票，重复点击可以撤回。

## 本地运行

使用 Node.js 22.13 或更新的 LTS 版本，以及支持 WebGL 2 的桌面浏览器。

```sh
npm ci
npm run build
npm start
```

打开 [本地页面](http://127.0.0.1:18782/)。修改前端后重新执行 `npm run build` 并刷新。运行 `npm test` 可检查许愿、撤回、数据持久化和可见范围。

- 前端用 Three.js 渲染。原始模型和贴图位于 `dist/media/`，构建只更新 `dist/` 中的 HTML、CSS 和 JavaScript。
- 许愿池使用 Node.js 和 SQLite。投票通过同站 Cookie 中的随机值识别浏览器，数据库保存其摘要、愿望和投票关系。清除 Cookie 或换浏览器会产生新身份。
- 本地数据库默认位于 `output/wishes.sqlite`。可通过 `STATE_DIRECTORY` 指定数据目录。使用 `node server.mjs list` 查看愿望，`node server.mjs publish ID` 确认公开，`node server.mjs hide ID` 隐藏。
- 生产模式下由 Web 服务器提供静态文件并转发 `/api/wishes`。管理命令只在服务器本地运行。

## 素材

橘猫「午后」的网格、骨架、毛发与动作使用 Blender 制作。毛色与虹膜使用生成图作为材质参考。环境光和沙发布料来自 [Poly Haven](https://polyhaven.com/a/lythwood_lounge)。
