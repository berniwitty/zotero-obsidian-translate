#!/usr/bin/env python3
"""把笔记库文件和 Obsidian 同步插件装进指定的笔记库。

- 笔记库里已有的文件一律不覆盖，只列出来。
- 插件的 main.js / manifest.json 会更新到本仓库的版本；你的插件设置（data.json）不动。
用法：python3 scripts/install.py --vault ~/Documents/PaperVault [--dry-run] [--paper-skill]
"""
import argparse
import shutil
from pathlib import Path

ASSETS = Path(__file__).resolve().parent.parent / "assets"
FOLDERS = ["Paper Notes", "Annotated", "Mechanisms", "Methods", "Parameters",
           "Contradictions", "Research Gaps", "Research Questions", "Weekly Reviews"]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--vault", required=True, type=Path, help="Obsidian 笔记库文件夹，不存在就新建")
    ap.add_argument("--dry-run", action="store_true", help="只打印要做什么，不写文件")
    ap.add_argument("--paper-skill", action="store_true",
                    help="同时把内置的 /paper skill（改自 Paperwise，生成双栏批注网页）装到 Claude Code 的 skills 文件夹；已有就不动")
    ap.add_argument("--skills-dir", type=Path, default=Path.home() / ".claude" / "skills",
                    help="Claude Code 的 skills 文件夹，一般不用改")
    args = ap.parse_args()
    vault = args.vault.expanduser().resolve()
    if vault.exists() and not vault.is_dir():
        ap.error(f"{vault} 不是文件夹")

    def copy(src, dst, overwrite=False):
        rel = dst.relative_to(vault) if dst.is_relative_to(vault) else dst
        if dst.exists():
            same = dst.read_bytes() == src.read_bytes()
            if not overwrite or same:
                print(f"  {'已是最新' if same else '已存在，保留你的版本'}：{rel}")
                return same
            print(f"  更新：{rel}")
        else:
            print(f"  新建：{rel}")
        if not args.dry_run:
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, dst)
        return True

    print(f"笔记库：{vault}" + ("（试运行，不写文件）" if args.dry_run else ""))
    for name in FOLDERS:
        if not (vault / name).is_dir():
            print(f"  新建文件夹：{name}/")
            if not args.dry_run:
                (vault / name).mkdir(parents=True, exist_ok=True)
    kept = []
    for src in sorted((ASSETS / "vault").rglob("*.md")):
        rel = src.relative_to(ASSETS / "vault")
        if not copy(src, vault / rel):
            kept.append(rel)
    plugin = vault / ".obsidian" / "plugins" / "zotero-annotation-sync"
    for name in ("main.js", "manifest.json"):
        copy(ASSETS / "obsidian-plugin" / name, plugin / name, overwrite=True)

    if args.paper_skill:
        skills = args.skills_dir.expanduser()
        dest = skills / "paper"
        src_dir = ASSETS / "paper-skill"
        rels = sorted(p.relative_to(src_dir) for p in src_dir.rglob("*") if p.is_file())
        print(f"\n/paper skill：{dest}")
        if dest.exists():
            print("  已存在，保留你的版本（想换成仓库版：先备份再删掉它，然后重新运行）")
        else:
            for rel in rels:
                print(f"  新建：{rel}")
                if not args.dry_run:
                    (dest / rel).parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(src_dir / rel, dest / rel)

    if kept:
        print("\n这些文件和仓库里的不一样，没有覆盖，需要的话自己合并：")
        for rel in kept:
            print(f"  {rel}  ←→  {ASSETS / 'vault' / rel}")
    print("\n接下来：用 Obsidian 打开这个文件夹 → 设置 → 第三方插件 → 退出受限模式 → 打开 Zotero Annotation Sync。")


if __name__ == "__main__":
    main()
