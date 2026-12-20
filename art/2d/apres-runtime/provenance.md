# 运行时资产来源与 AI 生成记录

日期：2026-12-20
工具：Cindy Art 插件 + Cindy Core Media（image.edit，模型 `openai/gpt-image-2` / provider `openai`）
参考：`art/2d/apres-animation/master/01_alpine_express_comp_v001_1600x900.png`（用户方向基准，仅作参考/编辑输入）
后处理：`tools/apres-runtime/build_assets.py`（色键、去绿边、裁剪、缩放、无缝化）、`tools/apres-runtime/sync_assets.mjs`（生成运行时清单）
人工筛选：所有生成图经查看比对后使用/重生成；角色姿态以 01 号青绿穿搭为唯一身份，未混用其他穿搭。

| 原始图 | 生成方式 | 受管媒体 (cindy-media) | 用途 |
| --- | --- | --- | --- |
| `source/keyart_gameview_v001.png` | 以 01 号原画为参考，重绘为后上方 3/4 跟随视角游戏基准图 | `cindy-media://blobs/293c1b0fd651a5adcad92be7edeef7cf3c7549a9ced307804b4572018589a2f8.png` | 视角/风格锚点、开始页背景 |
| `raw/cleanplate_v001.png` | 基于基准图移除角色与雪雾，补全空雪道 | `cindy-media://blobs/44acee5c36c1059ec163dfa816d0f0772e641b0dc0970fa9c469b96595332021.png` | 游戏净背景板 |
| `raw/char_glide_green_v001.png` | 基准图角色 → 纯绿幕 (#00FF00) 单独全身重绘 | `cindy-media://blobs/bde3d27b71e8dcca34ef09ff0a3ebfc50ec1cd20e8df3def0e80be35911c8037.png` | 直滑姿态 / 其余姿态参考 |
| `raw/char_tuck_green_v001.png` | 基于 glide 姿态改画：压低加速 | `cindy-media://blobs/1c7f7c802a9bf9cc404172386d5e65a0e00d5f9d36eca8d9d1ecdd6ebf4e890e.png` | 加速姿态 |
| `raw/char_carve_left_green_v001.png` | 基于 glide 姿态改画：向左刻滑 | `cindy-media://blobs/976ae58f2e2eaa001c472c48c55143f60fe0dd84d98262bb622c3b43901b2b9b.png` | 左转姿态 |
| `raw/char_carve_right_green_v001.png` | 基于 glide 姿态改画：向右刻滑 | `cindy-media://blobs/4eb100749ac280656408566c65cec40b028e98f01247111850bf6f8528521191.png` | 右转姿态 |
| `raw/char_brake_green_v001.png` | 基于 glide 姿态改画：横板减速 | `cindy-media://blobs/4c2fc84720d630171d2be501ede93509d7677c26967eaeaa1c100478ab99350f.png` | 减速姿态 |
| `raw/char_crash_green_v001.png` | 基于 glide 造型重绘：翻滚摔倒 | `cindy-media://blobs/114837106f8e80e9c139093976ff23d27699430b93492ce841cd4b7d62645464.png` | 备用姿态（当前不触发） |
| `raw/char_finish_green_v001.png` | 基于 glide 姿态改画：举臂庆祝 | `cindy-media://blobs/357a30dfcc9d1570d49c44e0108aab93c3296bf438f4a6d2e7eb4f7a509dc86a.png` | 终点姿态 |
| `raw/pines_green_v001.png` | 参考基准图画风生成三棵绿幕雪松 | `cindy-media://blobs/91c21c851850df13302b22b4f1188559fb8cacb5b247e8ec81a0d48bcd4ec283.png` | 松树透明精灵 ×3 |
| `raw/props_green_v001.png` | 参考基准图画风生成绿幕旗门与雪堆岩石 | `cindy-media://blobs/01c16f316df72f1dca0d019a26937e7e6570e0cc5b6c0d2e5331e06effdfe6fe.png` | 旗门、雪堆岩石精灵 |
| `raw/snow_tex_v001.png` | 参考基准图雪面生成压雪纹纹理 | `cindy-media://blobs/ba157a2b1ea9aca3c35a7a15a71c732ba5cbcf93037fd22a971099cd048ca412.png` | 雪面平铺纹理 |

说明：以上均为 AI 生成并经脚本后处理；参考原画仅作为风格/设计参考输入，未裁切或复用其像素。`raw/` 保留生成原图，运行时只使用构建后的导出文件。

## 匍匐与侧滚补图（2026-12-20）

参考为已有运行角色 `char2x/char_glide.png`，受管地址 `cindy-media://blobs/ab7bf763e6da39d39043a158260ac0bc13cf0cf69e33459bde27a2114d03469d.png`。使用同一 Cindy Art / GPT Image 2 图像编辑来源、high 质量，分别重绘新姿态；不是把旧图压扁或把普通站姿直接旋转作为全部动作。

| 新原图 | 生成结果 | 调用编号 | 用途 |
| --- | --- | --- | --- |
| `raw/char_prone_green_v001.png` | `cindy-media://blobs/1e143a396fdcf6732f6fd2e8c1d8219b1a2dd17b94b573d09ad73000374be3d3.png` | `46e06b86-7b66-4e8c-99a7-07ac70e67c12` | 胸腹俯低、双手撑板、双脚留在固定器的贴板姿态 |
| `raw/char_roll_tuck_green_v001.png` | `cindy-media://blobs/abcae1faa04db64eb26c87ab3fd462c77c61a578a111582151acc6415f1705e5.png` | `8b97a023-4e52-410a-ab93-793ca5918559` | 抱腿收身姿态；与原 glide 混合表现伸展，整个人板组合由角动量状态旋转 |

两图已检查身份、服装、单板纹样、双固定器、肩肘连接与四周留白。原件原样存放，透明导出和实际尺寸见 `manifest.json`。翻滚的角度、转速、起跳和落地由代码模拟；图片本身不包含物理结果。
