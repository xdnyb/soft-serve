## Git Commit Attribution

Keep the repository owner as the primary author of every commit assisted by Codex.
Append the following trailer once at the end of the commit message, separated
from the message body by a blank line.

```text
Co-authored-by: Codex <267193182+codex@users.noreply.github.com>
```

## 技术决策

- 比较重要技术方案时，评估体验收益、移动设备性能、实现难度和扩展性。
- 不默认现有技术路线一定正确，避免因已有代码产生路径依赖。
- 当同一问题经过多次调整仍未得到满意结果时，
  主动评估参数、实现和底层模型三个层面的问题。
- 对于存在较大不确定性的技术方案，优先考虑小规模、
  可对比、可回退的实验。
- 区分已经验证的事实、理论推断和未经验证的假设。
- 记录重大实验的结论、适用边界及遗留问题。

## 产品与体验

- 以最终游戏体验作为重要的技术决策依据。
- 综合考虑视觉可信度、操作手感、趣味性、移动设备性能和维护成本。
- 允许采用物理模拟、程序化动画、视觉近似等混合实现方式。
- 避免在没有明确体验收益的情况下追求过度的物理精度。

## 提交检查

- 提交前运行 `npm test` 和 `npm run build`，核对暂存文件。
- 使用仓库所有者的 GitHub noreply 邮箱作为作者和提交者邮箱。
- 个人传感器记录和私人文档仅保留在本地。
