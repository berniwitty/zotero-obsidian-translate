"""安装脚本的测试。运行：python3 tests/test_install.py"""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLUGIN = Path(".obsidian/plugins/zotero-annotation-sync")


def install(vault, *extra):
    return subprocess.run([sys.executable, ROOT / "scripts/install.py", "--vault", vault, *extra],
                          check=True, capture_output=True, text=True).stdout


class InstallTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.vault = Path(tmp.name) / "my vault"

    def test_dry_run_writes_nothing(self):
        out = install(self.vault, "--dry-run")
        self.assertFalse(self.vault.exists())
        self.assertIn("新建文件夹：Paper Notes/", out)

    def test_paper_skill(self):
        skills = Path(self.vault).parent / "skills"
        out = install(self.vault, "--paper-skill", "--skills-dir", str(skills))
        self.assertTrue((skills / "paper" / "SKILL.md").is_file())
        self.assertTrue((skills / "paper" / "references" / "template.css").is_file())
        self.assertTrue((skills / "paper" / "LICENSE").is_file())
        (skills / "paper" / "SKILL.md").write_text("mine")
        out = install(self.vault, "--paper-skill", "--skills-dir", str(skills))
        self.assertEqual((skills / "paper" / "SKILL.md").read_text(), "mine")
        self.assertIn("已存在，保留你的版本", out)

    def test_fresh_install(self):
        install(self.vault)
        for rel in ("CLAUDE.md", "Templates/论文笔记模板.md", PLUGIN / "main.js", PLUGIN / "manifest.json"):
            self.assertTrue((self.vault / rel).is_file(), rel)
        self.assertTrue((self.vault / "Paper Notes").is_dir())

    def test_keeps_user_files_and_settings(self):
        plugin = self.vault / PLUGIN
        plugin.mkdir(parents=True)
        (self.vault / "CLAUDE.md").write_text("mine")
        (plugin / "data.json").write_text("{}")
        (plugin / "main.js").write_text("old")
        out = install(self.vault)
        self.assertEqual((self.vault / "CLAUDE.md").read_text(), "mine")
        self.assertEqual((plugin / "data.json").read_text(), "{}")
        self.assertNotEqual((plugin / "main.js").read_text(), "old")
        self.assertIn("没有覆盖", out)


if __name__ == "__main__":
    unittest.main()
