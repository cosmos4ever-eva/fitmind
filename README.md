# FitMind

FitMind 是一个面向居家跟练场景的本地视频复盘原型。它在浏览器中处理用户选择的视频，使用姿态关键点生成结构化运动报告，并把“系统观察”“用户确认”和“历史对比”分开，避免在证据不足时给出确定结论。

在线体验：<https://cosmos4ever-eva.github.io/fitmind/>

## 当前能力

- 本地视频选择、播放、定位与姿态叠加
- 基于规则的动作阶段、次数、节奏与复盘时刻提取
- 结构化 `MotionReport`、拒答状态和用户确认
- 已确认训练的本地历史记录与同动作对比
- 有引用、能拒答的本地运动知识 RAG
- RAG 自动化评测工作台，覆盖检索、引用、拒答与个性化证据门
- 真实视频验收工作台，可记录 Ground Truth、误差、拒答与 Bad Case
- 可选的本地 MCP 记忆服务实验

原始视频只在浏览器本地处理，不会上传到服务端。当前教练建议主要来自确定性规则，并不等同于经过真人教练验证的实时指导。

## 运动知识 RAG

当前公开版使用浏览器内词项加权检索和受控模板生成，不调用云端大模型：

- 知识来源限定为 AAOS、CDC 与 NHS 等可核对页面；答案展示编号引用和来源链接。
- “我这次……”类问题必须有可评分的 `MotionReport`，否则拒答。
- 医疗诊断、损伤判断和治疗方案直接拒答，并展示运动安全来源。
- 题外问题或检索分数不足时不生成答案；检索得分和命中词可以展开检查。

这是一条完整的检索增强回答链路，但不是 LLM RAG。后续接入服务端模型时，可以替换生成器，同时保留现有的检索、引用、拒答与测试接口。

## 本地运行

Windows PowerShell：

```powershell
.\start-fitmind.ps1
```

然后打开：

- 主产品：<http://127.0.0.1:8503/fitmind-demo.html>
- 真实视频验收：<http://127.0.0.1:8503/fitmind-video-evaluation.html>
- RAG 自动化评测：<http://127.0.0.1:8503/fitmind-rag-evaluation.html>

也可以在仓库根目录运行：

```powershell
python -m http.server 8503 --bind 127.0.0.1
```

## 测试

```powershell
node --test tests/*.test.mjs
node --check fitmind-demo.js
node --check fitmind-video-evaluation.js
```

## 架构边界

主交互保持为 Web 前端，因为视频播放、MediaPipe 推理、姿态叠加与时间点跳转都依赖浏览器能力。只有在接入真实大模型、跨设备账户记忆或集中评测日志时，才需要增加独立后端；不需要为了“前后端分离”把主界面改成 Streamlit。

`fitmind-server/` 是本地结构化报告与记忆边界实验，不接收原始视频。详见 [fitmind-server/README.md](fitmind-server/README.md)。
