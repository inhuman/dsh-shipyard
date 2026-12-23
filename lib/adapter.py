"""Read a local Shipyard project. Never execute its launcher, commands or tests.

Run with the system interpreter, -ISB, a clean environment and the project as
cwd. Load only the exact reviewed validator bytes, never imports from cwd.
All writes, including the returned XML transformations, belong to DSH.
"""

import contextlib
import hashlib
import io
import json
import os
import re
import sys
import types
import xml.etree.ElementTree as ET
from pathlib import Path
from xml.parsers import expat


PINS = {
    'aggregate': '38a5e6c4d3db05b4eb82329185cf27dd77d2360e632c72d6a1cc7e84e21a70bc',
    'common': '123735c292021b692c6cc4e235464805118562c54b0aa2c420b09354cbf9922a',
    'project': '47fb149692fbbe2c60afe2ad8a377a5bfebee3fea673213684e27b3d844056d4',
    'journal': '13653e6edc32025a248ab94894d68399c85ed6421c479d9f8b083331eba3b8ab',
}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def load_validators():
    kit = Path('.shipyard')
    if kit.is_symlink() or not kit.is_dir():
        raise ValueError('Нужен локальный комплект Shipyard (.shipyard)')
    # aggregate импортируется journal: загружаем в порядке зависимостей.
    for name in ('aggregate', 'common', 'project', 'journal'):
        expected = PINS[name]
        path = kit / (name + '.py')
        if path.is_symlink() or not path.is_file() or path.stat().st_size > 256 * 1024:
            raise ValueError(f'{path}: нужен штатный валидатор Shipyard')
        data = path.read_bytes()
        if sha(data) != expected:
            raise ValueError(f'{path}: неподдерживаемая версия валидатора Shipyard')
        module = sys.modules[name] = types.ModuleType(name)
        exec(compile(data, str(path), 'exec'), module.__dict__)
    return sys.modules['common'], sys.modules['project'], sys.modules['journal']


def kit_digest():
    project.kit(False)
    paths = {common.regular(name) for name in ('shipyard', '.shipyard/__main__.py', 'CONSTITUTION.md')}
    common.require(os.access('shipyard', os.X_OK), 'shipyard: нужен исполняемый файл')
    if common.local('roles.xml').exists():
        paths.add(Path('roles.xml'))
    for name in project.SKILLS:
        folder = common.local(f'.dsh/skills/{name}')
        paths.add(common.regular(folder / 'SKILL.md'))
        for path in folder.rglob('*'):
            if not common.local(path).is_dir():
                paths.add(common.regular(path))
    return sha(journal.manifest(paths, full=True))


def render_registry(records):
    # Keep untouched nodes, processing instructions, comments and formatting
    # byte-for-byte. The canonical validator already checked the input schema.
    original = common.regular('codes.xml').read_bytes()
    parser = expat.ParserCreate()
    starts, ends = {}, {}
    current = None
    closing = None

    def start(tag, attrs):
        nonlocal current
        if tag == 'code':
            current = attrs['id']
            starts[current] = parser.CurrentByteIndex

    def end(tag):
        nonlocal closing
        pos = parser.CurrentByteIndex
        if tag == 'registry':
            closing = pos
        elif tag == 'code':
            if original[pos:].startswith(b'</code'):
                pos = original.index(b'>', pos) + 1
            ends[current] = pos

    parser.StartElementHandler, parser.EndElementHandler = start, end
    parser.Parse(original, True)
    edits, extra = [], []
    for row in records:
        key = row['id']
        node = ET.tostring(ET.Element('code', row), encoding='utf-8')
        if key in starts:
            edits.append((starts[key], ends[key], node))
        else:
            extra.append(b'  ' + node + b'\n')
    if extra:
        insert = b''.join(extra)
        if original[closing:].startswith(b'</registry'):
            edits.append((closing, closing, insert))
        else:
            common.require(original[closing-2:closing] == b'/>', 'codes.xml: неверный корень')
            edits.append((closing-2, closing, b'>\n' + insert + b'</registry>'))
    result = original
    for begin, stop, data in sorted(edits, reverse=True):
        result = result[:begin] + data + result[stop:]
    root = project.xml(result.decode(), 'codes.xml', 'registry')
    parsed = {node.attrib['id']: node.attrib for node in root}
    common.require(all(parsed[row['id']] == row for row in records), 'codes.xml: потеря данных')
    return result.decode()


def render_map(file, xml):
    path = common.local(file)
    common.require(path.name == 'AGENTS.md' and '```' not in xml and not re.search(r'^#', xml, re.M),
                   'Нужен XML карты без Markdown')
    folder = project.xml(xml, file, 'folder')
    common.require(folder.get('path') == str(path.parent) and folder.get('purpose', '').strip() and len(folder),
                   f'{file}: неверная папка или нет purpose')
    for node in folder:
        common.require(node.tag == 'module' and node.get('id') and node.get('file'), 'Нужен module с id и file')
        project.module_structure(node, file)
    text = common.regular(path).read_bytes().decode() if path.exists() else ''
    sections = list(re.finditer(r'^#{1,6} +Карта модулей *\r?\n(.*?)(?=^#{1,6} |\Z)', text, re.M | re.S))
    if not sections:
        sep = '\n\n' if text else ''
        return f'{text}{sep}## Карта модулей\n\n```xml\n{xml}\n```\n'
    blocks = list(re.finditer(r'^ *```xml *\r?\n(.*?)^ *``` *\r?$', sections[0][1], re.M | re.S))
    common.require(len(sections) == len(blocks) == 1, f'{file}: неоднозначная карта')
    offset = sections[0].start(1)
    return text[:offset + blocks[0].start(1)] + xml + '\n' + text[offset + blocks[0].end(1):]


def modules():
    result = {}
    for path, folder in project.folders():
        for node in folder:
            result[node.get('file', '')] = {
                'id': node.get('id'), 'map': str(path),
                'links': sorted((ref.text or '').strip() for ref in node.findall('links/*') if ref.tag in project.KINDS),
                'dependencies': sorted((ref.text or '').strip() for ref in node.findall('links/modules')),
                'invariants': [[inv.get(k) for k in ('id', 'accepts', 'checks', 'proof')]
                               for inv in node.findall('invariants/invariant')],
            }
    return result


def check_run(model, run, requests):
    common.identifier(run)
    manifest = common.regular(journal.BASE / run / 'state.sha256').read_bytes()
    common.require(manifest.startswith(journal.TREE.encode()), 'Нужен полный снимок без списка файлов')
    path = common.regular(journal.BASE / (run + '.jsonl'))
    before = sha(path.read_bytes())
    log = io.StringIO()
    with contextlib.redirect_stdout(log):
        try:
            journal.check(model, run, requests)
        except ValueError as exc:
            raise ValueError((log.getvalue() + str(exc))[:8192]) from exc
    evidence, results = [], {}
    for row in journal.rows(run):
        result = row['attrs']['result']
        file = result.partition('#')[0]
        results[file] = journal.digest(common.regular(file))
        evidence.append({**{k: row[k] for k in ('seq', 'claim', 'rev', 'invariant', 'at', 'signal')}, 'result': result})
    common.require(before == sha(path.read_bytes()), 'Журнал изменился во время проверки')
    common.require(all(row['signal'] == 'ok' for row in evidence), 'В журнале есть gap или fault')
    return {'run': run, 'state': journal.fingerprint(manifest), 'journal': before,
            'results': results, 'observations': evidence}


def probe(args):
    if args.get('template'):
        with contextlib.redirect_stdout(io.StringIO()):
            project.load(True)
        return {'template': True}
    kit = kit_digest()
    registry = project.registry()
    paths = sorted(journal.tree())
    manifest = journal.manifest(paths, full=True)
    files = {str(path): line[:66] for path, line in zip(paths, manifest.decode().split('\n')[1:])}
    info = {'kit': kit, 'registry': journal.digest(Path('codes.xml')), 'codes': registry,
            'files': files, 'state': journal.fingerprint(manifest), 'modules': {}, 'problems': []}
    for file in args.get('scope', []):
        path = common.local(file)
        common.require(not common.sensitive(path) and not path.is_dir() and
                       (not path.exists() or (file in files and path.stat().st_nlink == 1)),
                       f'Файл не допускается в область изменений: {file}')
    if 'records' in args:
        info['content'] = render_registry(args['records'])
    if 'xml' in args:
        info['content'] = render_map(args['file'], args['xml'])
    try:
        info['modules'] = modules()
        with contextlib.redirect_stdout(io.StringIO()):
            model = project.load()
        if 'run' in args:
            info['evidence'] = check_run(model, args['run'], args['requests'])
            common.require(info['state'] == info['evidence']['state'], 'Проект изменился во время проверки')
    except (ValueError, OSError) as exc:
        info['problems'].append(str(exc)[:8192])
    return info


if __name__ == '__main__':
    try:
        common, project, journal = load_validators()
        print(json.dumps(probe(json.load(sys.stdin)), ensure_ascii=False))
    except Exception as error:
        print(json.dumps({'error': str(error)[:4096]}))
