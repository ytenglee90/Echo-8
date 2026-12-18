"""Project-local regression tests. Run from the repo with python -m unittest tools.test_verification."""
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from tools import governance


class VerificationTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.artifact = self.root / 'portable.html'
        self.artifact.write_bytes(b'original')

    def invoke(self, fail_at=None, missing=False, errors=()):
        commands = []
        for name in ['catalog', 'test:e2e', 'build:portable', 'test:portable']:
            program = "with open('calls', 'a') as f: f.write(%r)" % (name + '\n')
            if name == fail_at:
                program += '\nraise SystemExit(7)'
            elif name == 'build:portable':
                program += "\nfrom pathlib import Path; Path('portable.html').write_bytes(b'rebuilt')"
            argv = [sys.executable, '-c', program]
            if missing and name == fail_at:
                argv = [str(self.root / 'missing-executable')]
            commands.append({'id': name, 'argv': argv})

        # Exercise the real CLI dispatch and child processes in an empty directory.
        # The stub supplies only synthetic inputs. No project approval data is written.
        output = StringIO()
        with (patch.object(governance, 'ROOT', self.root),
              patch.object(governance, 'check', return_value=(errors, {'commands': commands})) as preflight,
              patch.object(sys, 'argv', ['governance.py', 'verify']),
              redirect_stdout(output), redirect_stderr(output)):
            code = governance.main()
        preflight.assert_called_once_with(self.root, ready=True)
        log = self.root / 'calls'
        return code, log.read_text().splitlines() if log.exists() else [], output.getvalue()

    def test_preflight_rejection_runs_nothing(self):
        code, calls, _ = self.invoke(errors=['draft'])
        self.assertNotEqual(code, 0)
        self.assertEqual(calls, [])

    def test_first_failure_preserves_artifact(self):
        code, calls, output = self.invoke('catalog')
        self.assertNotEqual(code, 0)
        self.assertEqual(calls, ['catalog'])
        self.assertEqual(self.artifact.read_bytes(), b'original')
        self.assertIn('SKIPPED: test:e2e, build:portable, test:portable', output)

    def test_browser_failure_preserves_artifact(self):
        code, calls, output = self.invoke('test:e2e')
        self.assertNotEqual(code, 0)
        self.assertEqual(calls, ['catalog', 'test:e2e'])
        self.assertEqual(self.artifact.read_bytes(), b'original')
        self.assertIn('test:e2e: exit 7', output)
        self.assertIn('SKIPPED: build:portable, test:portable', output)

    def test_launch_failure_preserves_artifact(self):
        code, calls, output = self.invoke('test:e2e', missing=True)
        self.assertNotEqual(code, 0)
        self.assertEqual(calls, ['catalog'])
        self.assertEqual(self.artifact.read_bytes(), b'original')
        self.assertIn('test:e2e: not executed', output)
        self.assertIn('SKIPPED: build:portable, test:portable', output)

    def test_build_failure_never_tests_old_artifact(self):
        code, calls, output = self.invoke('build:portable')
        self.assertNotEqual(code, 0)
        self.assertEqual(calls, ['catalog', 'test:e2e', 'build:portable'])
        self.assertIn('SKIPPED: test:portable', output)

    def test_last_failure_is_not_success(self):
        code, calls, output = self.invoke('test:portable')
        self.assertNotEqual(code, 0)
        self.assertEqual(calls[-1], 'test:portable')
        self.assertNotIn('SKIPPED:', output)

    def test_success_runs_each_step_once_in_order(self):
        code, calls, output = self.invoke()
        self.assertEqual(code, 0)
        self.assertEqual(calls, ['catalog', 'test:e2e', 'build:portable', 'test:portable'])
        self.assertEqual(self.artifact.read_bytes(), b'rebuilt')
        self.assertNotIn('SKIPPED:', output)

    def test_project_checks_retain_order_and_native_script_names(self):
        config = json.loads((governance.ROOT / governance.PROJECT / 'verification.json').read_bytes())
        names = ['catalog', 'architecture:impact', 'typecheck', 'lint', 'test', 'test:e2e',
                 'test:performance-browser', 'build', 'build:portable', 'test:portable', 'test:architecture:report']
        self.assertEqual(config['required_checks'], names)
        self.assertEqual([c['id'] for c in config['commands']], names)
        self.assertEqual(config['commands'][0]['argv'], ['node', '--experimental-strip-types', 'tools/echo8-catalog.mjs'])
        for command in config['commands'][1:]:
            self.assertEqual(command['argv'], ['pnpm', 'run', command['id']])

    def test_pnpm_uses_installed_layout_and_refuses_auto_install(self):
        metadata = self.root / 'node_modules' / '.pnpm-workspace-state-v1.json'
        metadata.parent.mkdir()
        row = {'id': 'test:e2e', 'argv': ['pnpm', 'run', 'test:e2e']}
        for layout in (True, False):
            metadata.write_text(json.dumps({'settings': {'enableGlobalVirtualStore': layout}}))
            with (self.subTest(layout=layout),
                  patch.dict(os.environ, {'PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN': 'install'}, clear=True),
                  patch('shutil.which', return_value='resolved pnpm'),
                  patch('subprocess.run') as run):
                run.return_value.returncode = 7
                self.assertEqual(governance.run_step(self.root, row), 7)
                env = run.call_args.kwargs['env']
                self.assertEqual(env['pnpm_config_verify_deps_before_run'], 'error')
                self.assertNotIn('PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN', env)
                self.assertEqual(env['pnpm_config_enable_global_virtual_store'], str(layout).lower())
                self.assertEqual(env['COREPACK_ENABLE_NETWORK'], '0')
                run.assert_called_once_with(['resolved pnpm', 'run', 'test:e2e'], cwd=self.root, env=env, check=False)

    def test_pnpm_rejects_script_substitution(self):
        with patch('subprocess.run') as run, self.assertRaises(ValueError):
            governance.run_step(self.root, {'id': 'lint', 'argv': ['pnpm', 'run', 'build:portable']})
        run.assert_not_called()

