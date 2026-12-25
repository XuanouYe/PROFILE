# 演出条目维护

新增、导入或修改 Music 现场与 Opera 条目时，遵循 EDITING.md 的双向关联规则。每次完成前运行 `node scripts/sync-related.mjs`，再运行 `node scripts/sync-related.mjs --check`。检查新条目和所有受影响旧条目的 YAML `related`，把它们作为同一次修改交付。不能只依赖网页自动匹配。

同一指挥的所有公开演出跨年份、跨类别两两互链，按演出日期升序排列。保留人工关联，排除自身、重复项和草稿。更正指挥时检查原指挥组，双向移除仅因错误指挥产生的旧链接，再同步。删除或改名时一并清理或替换旧 slug。
