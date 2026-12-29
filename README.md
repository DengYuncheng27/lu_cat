# 赛博撸猫

[打开网页，摸摸「午后」](https://mimi.su7.space/)

窗边的橘猫还在睡。摸摸她，或者点一下旁边的红色毛线球。等她玩够了，按 **N** 伸手，她会凑近闻一闻，再把脸蹭过来。

![午后靠过来闻指尖](docs/preview.jpg)

## 陪她玩一会儿

- 在手机上，单指轻滑就能摸猫，双指一起拖动环看，捏合或张开缩放。松手后可以接着摸，点「视角」能快速回到全身或切换角度。
- 刚打开时她还在睡，背上的毛会随呼吸轻轻起伏。摸一下，留意耳朵。再摸两下，她会伸懒腰、坐起来舔爪子，再往你的手边走。把手停在胡须旁，等她来蹭。蹭完她就在手边趴下。
- 在「客厅」里点长榻上的空位，她会起身走到那里。点红色毛线球或按 **B**，看她追过去，再伸爪把球拨回来。
- 点窗户，引来一只小黄蝶。点柜子上的台灯或按 **L** 切换昼夜，夜里再点窗户，看看她怎么追萤火虫。网页会记住你选的光线。
- 醒来后轻点前爪等她回碰，沿着肩背慢慢摸，看她会不会踩奶。
- 网页版里，沿背顺毛时手掌会舒展开。移到耳根小幅来回挠，指尖会弯起来。按住下巴，等她把头抬起来。
- 按 **Z** 让她重新打盹或醒来，点「轻唤」或碰一下鼻尖也能叫醒她。点「伸手」可以直接和她打招呼。系统开启「减少动态效果」时，她会跳过大幅度起身和走动。
- 按 **1–5** 切换全身、侧面、背面、俯视和看脸，按 **6** 回到客厅。拖动空处环看，滚轮缩放。
- 点右上角的喇叭开启音效。慢慢顺毛、来回挠一挠，听听摩擦声和呼噜声的变化。轻唤时，她也会小声回应。按 **?** 查看玩法。

## 下一只，想摸谁？

点开右上角的「许愿池」。第一批有 64 个候选，分成猫咪、狗狗、小宠、鸟类、山野和水边六类。搜「二哈」能找到哈士奇，搜「边牧」能找到边境牧羊犬。想随便逛逛，可以把「人气优先」切到「随机看看」。

- 点一下卡片就能投票。可以选好几只，同一浏览器对每个候选只能投一票。再点一次可撤回。
- 没找到喜欢的？点「自己许愿」，写下动物和品种或花色。新愿望会先出现在「我投的」，经作者确认后才公开。
- 本地运行时，投票也留在本机。想让作者收到你的愿望，请在[线上许愿池](https://mimi.su7.space/)里提交。

喜欢这个项目，点一下标题旁的小爱心就行。总数包含初始的 15 颗心，每个浏览器可再点亮一颗，再点可以取消。也欢迎给 [赛博撸猫](https://github.com/DengYuncheng27/lu_cat) 点颗 Star。

## 本地运行

克隆仓库就能和奶牛猫「芝麻」玩。她的白手套、花纹、铃铛和骨架都由 [Three.js 代码](src/demo-cat.js) 生成。和网页版的「午后」一样，她会蹭手、打盹，也能在长榻上走动、拨球和扑蝶。你可以改改她的花纹，或给她换一条项圈。

![本地示例猫芝麻，戴着红项圈和小铃铛](docs/sesame.jpg)

使用 Node.js 22.13 或更新的 LTS 版本，以及支持 WebGL 2 的桌面浏览器。

```sh
npm ci
npm run build
npm start
```

打开 [本地页面](http://127.0.0.1:18782/)。修改前端后重新执行 `npm run build` 并刷新。运行 `npm test` 可检查许愿、撤回、数据持久化和可见范围。

- 前端用 Three.js 渲染。正式站的橘猫和三维手部模型单独维护，仓库不包含这两份模型，本地示例也不会从线上下载它们。示例使用图片显示手部，与正式站共用手势识别逻辑。构建时保留 `dist/media/` 里的图片和环境贴图，只更新 HTML、CSS 和 JavaScript。
- 项目点赞和许愿池使用 Node.js 和 SQLite，通过同站 Cookie 中的随机值识别浏览器。点赞与动物投票分开计数，分别保存不同的摘要。清除 Cookie 或换浏览器会产生新身份。
- 本地数据库默认位于 `output/wishes.sqlite`。可通过 `STATE_DIRECTORY` 指定数据目录。使用 `node server.mjs list` 查看愿望，`node server.mjs publish ID` 确认公开，`node server.mjs hide ID` 隐藏。
- 生产模式下由 Web 服务器提供静态文件并转发 `/api/wishes`。管理命令只在服务器本地运行。

## 素材

网页版橘猫「午后」的网格、骨架、毛发和基础动作使用 Blender 制作。浏览器用 Three.js 根据[触摸和清醒状态](src/companion.js)驱动[全身动作](src/posture.js)。她趴着时，[呼吸和耳尖微动](src/rest-motion.js)会随睡意和触摸变化。起身后，[行走路线](src/journey.js)决定每只爪子的落点，[四肢](src/stride-legs.js)跟着肩膀和髋部弯曲，[视线](src/attention.js)跟随毛线球。

午后迈步时，前爪离地会先收腕再前伸，落地前[肩胛和上臂](src/fore-limb.js)就开始准备承重。[后腿](src/hind-limb.js)分开求解膝、飞节和脚掌，后爪尽量跟进同侧前爪的落点。换脚时，肩膀和髋部错开起伏，头部相对平稳。

[肌肉形变](src/muscles.js)根据关节角度、附着点距离和承重情况调整皮下轮廓。制作午后时，先在本机用四面体有限元模拟转身、蹲下和伸展时软组织受到的挤压，再将这些形变压缩进模型。网页根据当前骨架姿势插值出[软组织形变](src/tissue.js)，并让胸腹和臀侧在加速、转向时稍稍滞后。

[皮肤和毛发](src/surface.js)共用一层控制点，弯腿时一起让出空间。[毛发受光](src/coat-normals.js)跟随变形后的曲面更新，肩背和腿根的明暗会随动作变化。示例猫芝麻使用简化骨架，可以独立运行。

动作参考包括[真猫慢走和低姿行走的高速录像](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0003808)、[前肢关节运动和肌电记录](https://pmc.ncbi.nlm.nih.gov/articles/PMC11737544/)以及[后肢三维运动学](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0197837)。

[客厅](src/interior.js)、[家具](src/furniture.js)和[庭院](src/garden.js)都在浏览器里生成。[玩耍](src/play.js)负责把步伐、拨球和看蝶串起来。

毛色与虹膜使用生成图作为材质参考。环境光和沙发布料来自 [Poly Haven](https://polyhaven.com/a/lythwood_lounge)。

[互动音效](src/sounds/)剪辑自 Freesound 上的 [CC0](https://creativecommons.org/publicdomain/zero/1.0/) 录音。声音随应用打包，开启音效并与页面交互后在本地解码。

- 顺毛、抓挠和轻触采用 [Sadiquecat](https://freesound.org/people/Sadiquecat/sounds/695629/) 和 [Rinus_Marais](https://freesound.org/people/Rinus_Marais/sounds/655462/) 录下的抚猫声。
- 呼噜和回应采用 TSP-Talk 录下的[呼噜声](https://freesound.org/people/TSP-Talk/sounds/846064/)和[猫叫声](https://freesound.org/people/TSP-Talk/sounds/808411/)，以及 [Valerie-Vivegnis 录下的颤音](https://freesound.org/people/Valerie-Vivegnis/sounds/865419/)。
- 轻唤采用 [Loonii 的唤猫声](https://freesound.org/people/Loonii/sounds/555814/)。
