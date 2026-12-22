"""Extract a GitHub delivery archive into a new task directory, rejecting unsafe entries."""
import pathlib
import stat
import sys
import zipfile


def extract(source, destination):
    target = pathlib.Path(destination).resolve()
    if target.exists():
        raise ValueError('Delivery destination must be new')
    with zipfile.ZipFile(source) as archive:
        members = archive.infolist()
        if len(members) > 10000 or sum(item.file_size for item in members) > 128 * 1024 * 1024:
            raise ValueError('Delivery archive exceeds limits')
        names = set()
        for item in members:
            name = item.orig_filename
            parts = pathlib.PurePosixPath(name).parts
            if (not name or '\\' in name or ':' in name or name.startswith('/') or
                    any(ord(character) < 32 for character in name) or
                    '..' in parts or name in names or
                    not (target / name).resolve().is_relative_to(target) or
                    stat.S_ISLNK(item.external_attr >> 16)):
                raise ValueError('Unsafe or duplicate archive entry')
            names.add(name)
        archive.extractall(target)


if __name__ == '__main__':
    extract(sys.argv[1], sys.argv[2])
