"""Move superseded documents into a verified, checksummed archive.

All moves are atomic renames within the workspace. No delete or overwrite fallback.
"""
from pathlib import Path
import hashlib
import json

ROOT=Path(__file__).resolve().parents[2]
ARCHIVE=ROOT/'Old_Versions'
TARGETS=[
 (ROOT/'Property_Management_System_PRD_v1.1_APPROVED.md',ARCHIVE/'requirements/Property_Management_System_PRD_v1.1_APPROVED.md'),
 (ROOT/'Property_Management_System_FRS_v1.1.md',ARCHIVE/'requirements/Property_Management_System_FRS_v1.1.md'),
 (ROOT/'Documentation_v1.0',ARCHIVE/'Documentation_v1.0'),
 (ROOT/'docs/implementation/archive/phase-0-agency-v1.0',ARCHIVE/'phase-0-agency-v1.0'),
]

def checked(path):
    resolved=path.resolve()
    if resolved==ROOT or not resolved.is_relative_to(ROOT):
        raise RuntimeError(f'Refusing path outside intended workspace: {resolved}')
    return resolved


def main():
    checked(ARCHIVE)
    for source,target in TARGETS:
        checked(source); checked(target)
        existing=source if source.exists() else target
        if not existing.exists(): raise FileNotFoundError(existing)
        if source.exists() and target.exists(): raise FileExistsError(target)
        if existing.is_dir():
            for child in existing.rglob('*'): checked(child)
    ARCHIVE.mkdir(exist_ok=True)
    manifest_path=ARCHIVE/'archive-manifest.json'
    if not manifest_path.exists():
        entries=[]
        for source,target in TARGETS:
            existing=source if source.exists() else target
            files=sorted(existing.rglob('*')) if existing.is_dir() else [existing]
            for file in files:
                if not file.is_file() or file.name.startswith('~$'): continue
                suffix=file.relative_to(existing) if existing.is_dir() else None
                old=source/suffix if suffix else source
                new=target/suffix if suffix else target
                entries.append({'previous_path':old.relative_to(ROOT).as_posix(),
                                'archived_path':new.relative_to(ROOT).as_posix(),
                                'sha256':hashlib.sha256(file.read_bytes()).hexdigest()})
        manifest_path.write_text(json.dumps({'date':'2026-11-20','authorization':'User explicitly requested a folder preserving old versions.',
            'entries':entries,'temporary_word_lock_files':'Excluded from checksum inventory; no documents deleted.'},indent=2)+'\n',encoding='utf-8')
    for source,target in TARGETS:
        if not source.exists(): continue
        target.parent.mkdir(parents=True,exist_ok=True)
        checked(source); checked(target)
        source.rename(target)
    manifest=json.loads(manifest_path.read_text(encoding='utf-8'))
    for entry in manifest['entries']:
        file=checked(ROOT/entry['archived_path'])
        assert file.is_file() and hashlib.sha256(file.read_bytes()).hexdigest()==entry['sha256'],file
    (ARCHIVE/'README.md').write_text('''# Preserved previous versions

Archived on 20 November 2026 at the user's request. File contents are preserved; [archive-manifest.json](archive-manifest.json) records original paths, archived paths and SHA-256 checksums.

- [requirements](requirements/): previous PRD1.1 and FRS1.1.
- [Documentation_v1.0](Documentation_v1.0/): previous technical/planning Word and Markdown documents, including assets.
- [phase-0-agency-v1.0](phase-0-agency-v1.0/): historical agency-model readiness records and generation scripts. Historical internal relative links retain their original context; use this archive index/current manifest to locate moved files.

The original client Word document remains in the workspace root as a source reference. Current approved specifications are in [Documentation_v1.1](../Documentation_v1.1/INDEX.md). Historical approval labels describe the previous version only. No older business model is an active implementation instruction.
''',encoding='utf-8')
    print(json.dumps({'archive':str(ARCHIVE),'files_verified':len(manifest['entries']),'old_locations_removed_by_rename':all(not s.exists() for s,t in TARGETS)},indent=2))


if __name__=='__main__': main()
