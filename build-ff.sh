#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 - "${1:-guy-tab-ieri.xpi}" <<'PY'
import json
import sys
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

source = Path('extension')
manifest = json.loads((source / 'manifest.json').read_text())
manifest.update(json.loads(Path('firefox-manifest.json').read_text()))
manifest.pop('minimum_chrome_version', None)
output = Path(sys.argv[1])
with ZipFile(output, 'w', ZIP_DEFLATED) as archive:
    archive.writestr('manifest.json', json.dumps(manifest, indent=2) + '\n')
    for name in ['popup.html', 'popup.js', 'background.js', 'icon.png', 'guy-hot-dogs.png']:
        archive.write(source / name, name)
    for path in sorted((source / 'fieri').rglob('*.png')):
        archive.write(path, path.relative_to(source))
print(f'Built {output}')
PY
