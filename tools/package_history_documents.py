"""Build a private, content-addressed update from a copied Windows export."""
import json
import sys
import zipfile
from pathlib import Path

root = Path(sys.argv[1]).resolve()
manifest = json.loads((root / 'incremental-documents.json').read_text(encoding='utf-8'))
output = root / 'rhcs-history-documents.zip'
with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
    archive.writestr('manifest.json', json.dumps(manifest, ensure_ascii=False))
    added = set()
    for doc in manifest['documents']:
        source = (root / 'documents' / doc['path']).resolve()
        if not source.is_relative_to(root / 'documents'):
            raise ValueError('Document outside the copied export')
        name = doc['objectKey'].split('/')[-1]
        if name not in added:
            archive.write(source, name)
            added.add(name)
print(json.dumps({'references': len(manifest['documents']), 'files': len(added), 'zipBytes': output.stat().st_size}))
