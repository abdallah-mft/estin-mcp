# estin-mcp

Study server for ESTIN students: course material as clean Markdown, served to AI apps over MCP. Private for now.

Course files are not in this repository. `raw/` holds the sources, `data/` the cleaned output; both stay on the maintainer's machine.

- Cleaning rules: [docs/CLEANING.md](docs/CLEANING.md)
- Drafts: `uv run --no-project --with pymupdf4llm==0.0.27 --with python-pptx python -I scripts/draft.py`
- Check and index: `python -I scripts/check.py`
