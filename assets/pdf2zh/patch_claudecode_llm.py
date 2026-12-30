# SPDX-License-Identifier: AGPL-3.0-only
# 含 pdf2zh-next（https://github.com/PDFMathTranslate-next/PDFMathTranslate-next，AGPL-3.0，版权归其作者）
# translator/translator_impl/claudecode.py 和 config/translate_engine_model.py 的少量代码片段，
# 本文件按 AGPL-3.0 发布，全文见仓库 LICENSES/AGPL-3.0.txt。修改：2026-11-03 编写，2026-12-30 整理注释。
"""给 pdf2zh_next 的 ClaudeCode 引擎打补丁，让它支持 LLM 模式。

打上以后：
- 自动术语提取可以用 Claude Code（原来选 claudecode 会被自动关掉）
- BabelDOC 改用批量翻译（一次请求翻多段），调用次数大幅减少
- 自定义术语表（glossary）也能用

脚本可重复运行：已打过补丁就跳过。start.sh 每次启动服务前都会跑一遍，
pdf2zh_next 升级覆盖掉补丁后会自动补回。
用法：<venv>/bin/python patch_claudecode_llm.py
"""

import sys
from pathlib import Path

import pdf2zh_next

MARK = "# [patched: claudecode-llm]"
ROOT = Path(pdf2zh_next.__file__).parent


def patch_settings():
    path = ROOT / "config" / "translate_engine_model.py"
    src = path.read_text()
    if MARK in src:
        return "settings: already patched"
    old = '''    translate_engine_type: Literal["ClaudeCode"] = Field(default="ClaudeCode")
'''
    new = f'''    translate_engine_type: Literal["ClaudeCode"] = Field(default="ClaudeCode")
    {MARK}
    support_llm: Literal["yes", "no"] = Field(
        default="yes", description="Whether the translator supports LLM"
    )
'''
    if src.count(old) != 1:
        sys.exit(f"settings: anchor not found in {path}, pdf2zh_next may have changed")
    path.write_text(src.replace(old, new))
    return "settings: patched"


def patch_translator():
    path = ROOT / "translator" / "translator_impl" / "claudecode.py"
    src = path.read_text()
    if MARK in src:
        return "translator: already patched"

    # 1) 把发请求的部分抽成 _run_claude(message)，do_translate 和 do_llm_translate 共用
    old_head = '''    def do_translate(self, text, rate_limit_params: dict = None) -> str:
        messages = self.prompt(text)
        input_data = json.dumps({"type": "user", "message": messages[0]})
'''
    new_head = f'''    def do_translate(self, text, rate_limit_params: dict = None) -> str:
        messages = self.prompt(text)
        return self._run_claude(messages[0])

    {MARK}
    @retry(
        retry=retry_if_exception_type(
            (subprocess.CalledProcessError, subprocess.TimeoutExpired)
        ),
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=2, min=2, max=15),
        before_sleep=before_sleep_log(logger, logging.WARNING),
    )
    def do_llm_translate(self, text, rate_limit_params: dict = None):
        # BabelDOC 先用 None 探测是否支持 LLM 模式
        if text is None:
            return None
        # text 已经是 BabelDOC 拼好的完整提示词（批量翻译 / 术语提取），原样发送
        return self._run_claude({{"role": "user", "content": text}})

    def _run_claude(self, message) -> str:
        input_data = json.dumps({{"type": "user", "message": message}})
'''
    # 2) 批量请求更长，超时从 120 秒放宽到 300 秒
    old_timeout = "process.communicate(input=input_data, timeout=120)"
    new_timeout = "process.communicate(input=input_data, timeout=300)"

    if src.count(old_head) != 1 or src.count(old_timeout) != 1:
        sys.exit(f"translator: anchor not found in {path}, pdf2zh_next may have changed")
    src = src.replace(old_head, new_head).replace(old_timeout, new_timeout)
    path.write_text(src)
    return "translator: patched"


if __name__ == "__main__":
    print(patch_settings())
    print(patch_translator())
