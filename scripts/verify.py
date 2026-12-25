#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""验收：文件白名单比对 + 核心回归测试。

用法：python scripts/verify.py .collab/tasks/TASK-001.md
"""

import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from dispatch_codex import parse_allowed, snapshot, sha256  # noqa: E402

RUNS = os.path.join(ROOT, ".collab", "runs")


def main():
    if len(sys.argv) != 2:
        print("用法: python scripts/verify.py <工单路径>", file=sys.stderr)
        sys.exit(2)
    task_path = os.path.abspath(sys.argv[1])
    with open(task_path, encoding="utf-8") as f:
        allowed = set(parse_allowed(f.read()))
    task_id = os.path.splitext(os.path.basename(task_path))[0]
    before_path = os.path.join(RUNS, task_id + ".before.json")
    if not os.path.isfile(before_path):
        print(f"缺少基线快照: {before_path}", file=sys.stderr)
        sys.exit(2)
    with open(before_path, encoding="utf-8") as f:
        before = json.load(f)
    after_path = os.path.join(RUNS, task_id + ".after.json")
    after = json.load(open(after_path, encoding="utf-8")) if os.path.isfile(after_path) else snapshot()

    changed = set()
    for k in set(before) | set(after):
        if before.get(k) != after.get(k):
            changed.add(k)
    outside = sorted(changed - allowed)
    print(f"CHANGED ({len(changed)}): {', '.join(sorted(changed)) or 'none'}")
    if outside:
        print(f"GATE-6 FAIL（越界改动）: {', '.join(outside)}")

    test_file = os.path.join(ROOT, "tests", "core.test.js")
    test_ok = True
    test_out = "未发现 tests/core.test.js"
    if os.path.isfile(test_file):
        p = subprocess.run(["node", test_file], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
        test_ok = p.returncode == 0
        test_out = (p.stdout + p.stderr).strip()
        print(test_out)

    # 单文件红线：HTML 不得引用外部脚本/样式
    html = os.path.join(ROOT, "五子棋.html")
    ext_refs = []
    if os.path.isfile(html):
        with open(html, encoding="utf-8") as f:
            content = f.read()
        for needle in ("<script src=", "<link rel=\"stylesheet\""):
            if needle in content:
                ext_refs.append(needle)
    print(f"GATE-5 单文件约束: {'PASS' if not ext_refs else 'FAIL ' + str(ext_refs)}")

    audit = os.path.join(RUNS, task_id + ".audit.md")
    lines = [
        f"# {task_id} 验收结论",
        "",
        f"- 改动文件: {', '.join(sorted(changed)) or '无'}",
        f"- 白名单越界: {', '.join(outside) or '无'}",
        f"- 核心回归测试: {'PASS' if test_ok else 'FAIL'}",
        f"- 单文件红线: {'PASS' if not ext_refs else 'FAIL'}",
        "",
        "## 测试输出",
        "```",
        test_out[-4000:],
        "```",
    ]
    with open(audit, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    ok = not outside and test_ok and not ext_refs
    print(f"VERDICT: {'PASS' if ok else 'FAIL'} | AUDIT: {audit}")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
