"""Export the small Fish client. The binary is built by .github/workflows/linux.yml."""
from pathlib import Path
src=Path(__file__).resolve().parent
client=src.parent/"Hop-install.fish"
client.write_text((src/"cachyos/install.fish").read_text(encoding="utf-8"),encoding="utf-8",newline="\n")
print(client,client.stat().st_size,"bytes")
