# Après Alpine · 运行时美术资产（apres-runtime）

本目录是从 `art/2d/apres-animation/` 的五张原画基准出发，为单段雪道可玩原型新制作的**真正运行资产**，不修改上游原画库。

## 目录

```
raw/               AI 生成原始图（保留原样，供追溯）
source/            游戏视角基准原画 keyart_gameview_v001.png
bg/                净背景板：bg_scene_1280x720.jpg / .png / bg_scene_1600x900.png / @2x
char/              角色 9 张姿态全尺寸透明母版
char2x/            运行时用半尺寸（drawImage 放大 2 倍内）透明精灵 + 锚点见 manifest.json
env/               松树（3 种）、雪堆岩石、旗门、雪面平铺纹理（jpg/png）
manifest.json      运行时资产清单（尺寸、锚点、文件）
provenance.md      AI 生成与后处理来源记录
```

## 重建

```bash
python tools/apres-runtime/build_assets.py
node tools/apres-runtime/sync_assets.mjs
```

`build_assets.py` 负责：绿幕色键（软阈值 + 去绿边）→ 裁剪 → 母版与半尺寸导出；背景裁切 16:9 并导出；松树/旗门按列空隙切分；雪面纹理镜像无缝化。保留旧 `anchor` 供兼容，但新版使用 `contact`：依据透明轮廓下沿，在板体中段拟合实际板底接触线，排除翘起的板头/板尾。

## 关键规格

- 角色：9 个姿态（glide / tuck / carve_left / carve_right / brake / finish / crash / prone / roll_tuck），保持同一服装、板面、固定器、比例与主光方向。prone 和 roll_tuck 为本轮新增原画，经抠像和接触线标定接入。
- 透明：RGBA，直通 Alpha；无绿边（阈值在 `build_assets.py` 中可调）。
- 接地：`contact.center/left/right/boardSpan` 定义实际板底接触线。角色、阴影、雪痕和障碍共用 `APRES.projectGround`，板长按 1.7 m 投影；地形起伏、侧向移动和转向会影响实际屏幕接点，不再固定为最低像素或凭空增加 bob。
- 新版背景只取天空和远山段，原画中的固定前景雪道不再叠入可滑雪面；松树、旗门、岩石和低飘带均按统一世界坐标投影。
- 已知边界：姿态为单张关键姿态，不是逐帧序列；背景远山未单独拆层；均见 `docs/apres/README.md` 第 4 节。
