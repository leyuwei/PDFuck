"""Archive the 2.2.4 selection cases with synthetic text and neutral geometry."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = ROOT / 'tests/fixtures'
spec = importlib.util.spec_from_file_location('archive', ROOT / 'tests/scripts/sanitize-fixtures-2117.py')
archive = importlib.util.module_from_spec(spec)
spec.loader.exec_module(archive)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('source', type=Path)
    parser.add_argument('--table', action='store_true')
    args = parser.parse_args()
    source = args.source
    name = 'e0e1f40e6e7f42d097c964118c7926c0.pdf' if args.table else '0cfe6596149f4d66bfaea668955c783b.pdf'
    options = {'split_graphics': True, 'preserve_thin_fills': True} if args.table else {'graphic_placeholder': (80, 89.2, 532, 343.4)}
    before = hashlib.sha256(source.read_bytes()).digest()
    with TemporaryDirectory(dir=FIXTURES) as directory:
        target = Path(directory) / name
        entry = archive.rebuilder.sanitize(source, target, **options)
        audit = archive.audit(source, target, min_chars=8, min_alnum=7) if args.table else archive.audit(source, target)
        assert hashlib.sha256(source.read_bytes()).digest() == before
        target.replace(FIXTURES / name)
    manifest = FIXTURES / 'sanitization-manifest.json'
    data = json.loads(manifest.read_text(encoding='utf-8'))
    data['fixtures'] = [item for item in data['fixtures'] if item['file'] != name] + [entry]
    manifest.write_text(json.dumps(data, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(audit))
