'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const workflowDir = path.join(root, '.github', 'workflows');
const workflowFiles = fs.readdirSync(workflowDir).filter((name) => name.endsWith('.yml')).sort();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const readWorkflow = (name) => read(path.join('.github', 'workflows', name));
const allWorkflows = workflowFiles.map(readWorkflow).join('\n');

const PINNED = {
  'actions/checkout': '11bd71901bbe5b1630ceea73d27597364c9af683',
  'actions/setup-node': '8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce',
  'actions/upload-artifact': 'ea165f8d65b6e75b540449e92b4886f43607fa02',
  'actions/download-artifact': 'd3f86a106a0bac45b974a628896c90dbdf5c8093',
  'actions/attest': '1e69f48acb82d1966a394da916b4c1698aa569d6'
};

function getJobBlock(text, name) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line === `  ${name}:`);
  assert.notEqual(start, -1, `missing job ${name}`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^  [A-Za-z0-9_-]+:\s*$/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

function getSteps(jobText) {
  const lines = jobText.split('\n');
  const start = lines.findIndex((line) => line === '    steps:');
  assert.notEqual(start, -1, 'missing steps block');
  const steps = [];
  let current = null;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^      - /.test(lines[i])) {
      if (current) steps.push(current.join('\n'));
      current = [lines[i]];
    } else if (current) {
      current.push(lines[i]);
    }
  }
  if (current) steps.push(current.join('\n'));
  return steps;
}

function permissionBlocks(text) {
  const lines = text.split('\n');
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^(\s*)permissions:\s*(.*)$/);
    if (!match) continue;
    const indent = match[1].length;
    const rest = match[2].trim();
    if (rest) {
      blocks.push({ indent, perms: rest === '{}' ? {} : { _raw: rest } });
      continue;
    }
    const perms = {};
    for (let j = i + 1; j < lines.length; j++) {
      if (!lines[j].trim()) continue;
      const childIndent = (lines[j].match(/^\s*/) || [''])[0].length;
      if (childIndent <= indent) break;
      const pair = lines[j].trim().match(/^([A-Za-z0-9_-]+):\s*(\S+)$/);
      if (pair) perms[pair[1]] = pair[2];
    }
    blocks.push({ indent, perms });
  }
  return blocks;
}

function jobPermissions(jobText) {
  const blocks = permissionBlocks(jobText);
  assert.equal(blocks.length, 1, 'job should have exactly one permissions block');
  return blocks[0].perms;
}

test('every GitHub Action is pinned to the approved full commit ID', () => {
  let usesCount = 0;
  const seen = new Set();
  for (const file of workflowFiles) {
    const text = readWorkflow(file);
    const matches = [...text.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)\s*$/gm)];
    for (const match of matches) {
      usesCount++;
      const ref = match[1];
      assert.match(ref, /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)?@[0-9a-f]{40}$/, `${file}: ${ref}`);
      const [action, sha] = ref.split('@');
      assert.ok(Object.hasOwn(PINNED, action), `${file}: unexpected Action ${action}`);
      assert.equal(sha, PINNED[action], `${file}: ${action} is not pinned to the approved commit`);
      seen.add(action);
    }
  }
  assert.ok(usesCount >= 5, 'expected the approved Actions to be used');
  for (const action of Object.keys(PINNED)) {
    assert.ok(seen.has(action), `expected ${action} to be used`);
  }
});

test('setup-node caching is disabled everywhere and no cache action or cache key is used', () => {
  for (const file of workflowFiles) {
    const text = readWorkflow(file);
    assert.doesNotMatch(text, /actions\/cache/i);
    assert.doesNotMatch(text, /^\s*cache:\s*\S/m, `${file}: cache input should not be set`);
    assert.doesNotMatch(text, /cache-dependency-path/i);
    const setupSteps = text.split(/\n(?=      - )/).filter((step) => /^      - uses:\s*actions\/setup-node@/.test(step));
    assert.ok(setupSteps.length > 0, `${file}: expected setup-node`);
    for (const step of setupSteps) {
      assert.match(step, /^\s+package-manager-cache:\s*false\s*$/m, `${file}: automatic package manager cache must be off`);
    }
  }
});

test('CI runs on main pushes and pull requests with read-only permissions and uploads nothing', () => {
  const ci = readWorkflow('ci.yml');
  assert.match(ci, /^on:\n  push:\n    branches:\n      - main\n  pull_request:/m);
  const blocks = permissionBlocks(ci);
  assert.equal(blocks.length, 2);
  for (const block of blocks) assert.deepEqual(block.perms, { contents: 'read' });
  assert.doesNotMatch(ci, /\bwrite\b/);
  assert.doesNotMatch(ci, /upload-artifact/i);
  assert.doesNotMatch(ci, /artifact/i);

  const job = getJobBlock(ci, 'test');
  assert.match(job, /^    runs-on: windows-latest$/m);
  assert.match(job, /node-version:\s*24\s*$/m);
  const steps = getSteps(job);
  assert.equal(steps.length, 4);
  assert.match(steps[0], /uses:\s*actions\/checkout@/);
  assert.match(steps[1], /uses:\s*actions\/setup-node@/);
  assert.match(steps[2], /run:\s*npm ci\s*$/m);
  assert.match(steps[3], /run:\s*npm test\s*$/m);
});

test('release build validates tags, builds, checksums, and uploads only the two versioned files for pushed v tags', () => {
  const release = readWorkflow('release.yml');
  assert.match(release, /^on:\n  push:\n    tags:\n      - 'v\*'\n  workflow_dispatch:/m);
  assert.doesNotMatch(release, /1\.0\.0/, 'workflows must derive file names from the version');
  const topLevel = permissionBlocks(release).find((block) => block.indent === 0);
  assert.deepEqual(topLevel.perms, {});

  const build = getJobBlock(release, 'build');
  assert.match(build, /^    runs-on: windows-latest$/m);
  assert.deepEqual(jobPermissions(build), { contents: 'read' });
  const steps = getSteps(build);
  assert.match(steps[0], /uses:\s*actions\/checkout@/);
  assert.match(steps[1], /uses:\s*actions\/setup-node@/);
  assert.match(steps[1], /node-version:\s*24\s*$/m);

  const indexOf = (needle) => steps.findIndex((step) => step.includes(needle));
  const namesIndex = indexOf('Read versioned file names');
  const tagIndex = indexOf('Check tag matches package.json');
  const installIndex = indexOf('run: npm ci');
  const testIndex = indexOf('run: npm test');
  const buildIndex = indexOf('run: npm run build:win');
  const sumsIndex = indexOf('Write SHA256SUMS.txt');
  const uploadIndex = indexOf('Upload installer artifacts');
  assert.ok(namesIndex >= 0 && tagIndex >= 0 && installIndex >= 0 && testIndex >= 0 && buildIndex >= 0 && sumsIndex >= 0 && uploadIndex >= 0);
  assert.ok(tagIndex < installIndex && installIndex < testIndex && testIndex < buildIndex && buildIndex < sumsIndex && sumsIndex < uploadIndex);

  assert.match(steps[namesIndex], /package\.json/);
  assert.match(steps[namesIndex], /ConvertFrom-Json/);
  assert.match(steps[namesIndex], /Haggister-Setup-\$\(\$pkg\.version\)\.exe/);

  const tagStep = steps[tagIndex];
  assert.match(tagStep, /if:\s*\$\{\{\s*github\.event_name == 'push' && startsWith\(github\.ref, 'refs\/tags\/v'\)\s*\}\}/);
  assert.match(tagStep, /package\.json/);
  assert.match(tagStep, /v\$\(\$pkg\.version\)/);
  assert.match(tagStep, /github\.ref_name/);
  assert.match(tagStep, /throw /);

  const sumsStep = steps[sumsIndex];
  assert.match(sumsStep, /steps\.names\.outputs\.installer/);
  assert.match(sumsStep, /SHA256SUMS\.txt/);
  assert.match(sumsStep, /Get-FileHash/);
  assert.match(sumsStep, /WriteAllText/);
  assert.match(sumsStep, /Write-Host "Size:/);
  assert.match(sumsStep, /Write-Host "SHA-256:/);

  const upload = steps[uploadIndex];
  assert.match(upload, /if:\s*\$\{\{\s*github\.event_name == 'push' && startsWith\(github\.ref, 'refs\/tags\/v'\)\s*\}\}/);
  assert.match(upload, /name:\s*haggister-windows-installer-\$\{\{\s*github\.ref_name\s*\}\}/);
  assert.match(upload, /retention-days:\s*3\s*$/m);
  assert.match(upload, /if-no-files-found:\s*error/);
  assert.match(upload, /dist\/\$\{\{\s*steps\.names\.outputs\.installer\s*\}\}/);
  assert.match(upload, /dist\/SHA256SUMS\.txt/);
  const uploadPath = upload.split('\n').filter((line) => /^\s+dist\//.test(line)).map((line) => line.trim());
  assert.deepEqual(uploadPath, [
    'dist/${{ steps.names.outputs.installer }}',
    'dist/SHA256SUMS.txt'
  ]);
  assert.equal((allWorkflows.match(/uses:\s*actions\/upload-artifact@/g) || []).length, 1);
});

test('uploads, release, and cleanup run only for a pushed v tag', () => {
  const release = readWorkflow('release.yml');
  const build = getJobBlock(release, 'build');
  const upload = getSteps(build).find((step) => step.includes('actions/upload-artifact@'));
  assert.match(upload, /if:\s*\$\{\{\s*github\.event_name == 'push' && startsWith\(github\.ref, 'refs\/tags\/v'\)\s*\}\}/);

  const releaseJob = getJobBlock(release, 'release');
  assert.match(releaseJob, /^    if:\s*\$\{\{\s*github\.event_name == 'push' && startsWith\(github\.ref, 'refs\/tags\/v'\)\s*\}\}$/m);

  const cleanupJob = getJobBlock(release, 'cleanup');
  assert.match(cleanupJob, /^    if:\s*\$\{\{\s*needs\.release\.result == 'success' && github\.event_name == 'push' && startsWith\(github\.ref, 'refs\/tags\/v'\)\s*\}\}$/m);
});

test('release job installs nothing, verifies checksums and attestation, and creates only a draft with the two files', () => {
  const release = readWorkflow('release.yml');
  const job = getJobBlock(release, 'release');
  assert.match(job, /^    needs: build$/m);
  assert.match(job, /^    runs-on: ubuntu-latest$/m);
  assert.deepEqual(jobPermissions(job), {
    contents: 'write',
    'id-token': 'write',
    attestations: 'write'
  });
  assert.doesNotMatch(job, /npm (?:ci|install|test)/);
  assert.doesNotMatch(job, /actions\/setup-node/);
  assert.doesNotMatch(job, /actions\/upload-artifact/);

  const steps = getSteps(job);
  const uses = steps.flatMap((step) => [...step.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)\s*$/gm)].map((match) => match[1]));
  assert.deepEqual(uses, [
    `actions/checkout@${PINNED['actions/checkout']}`,
    `actions/download-artifact@${PINNED['actions/download-artifact']}`,
    `actions/attest@${PINNED['actions/attest']}`
  ]);

  const download = steps.find((step) => step.includes('actions/download-artifact@'));
  assert.match(download, /name:\s*haggister-windows-installer-\$\{\{\s*github\.ref_name\s*\}\}/);
  assert.match(download, /path:\s*release-artifacts/);

  const names = steps.find((step) => step.includes('Resolve versioned file names'));
  assert.match(names, /version="\$\{GITHUB_REF_NAME#v\}"/);
  assert.match(names, /Haggister-Setup-\$\{version\}\.exe/);
  assert.match(names, /docs\/release-notes\/\$\{GITHUB_REF_NAME\}\.md/);

  assert.match(job, /sha256sum -c SHA256SUMS\.txt/);
  assert.match(job, /subject-path:\s*release-artifacts\/\$\{\{\s*steps\.names\.outputs\.installer\s*\}\}/);
  assert.match(job, /gh attestation verify "release-artifacts\/\$\{\{\s*steps\.names\.outputs\.installer\s*\}\}" --repo "\$GITHUB_REPOSITORY"/);

  assert.equal((job.match(/gh release create/g) || []).length, 1);
  assert.match(job, /gh release create "\$GITHUB_REF_NAME" \\/);
  assert.match(job, /--draft/);
  assert.doesNotMatch(job, /--draft[= ]false/);
  assert.doesNotMatch(job, /gh release (?:upload|edit|publish)/);

  const createBlock = job.slice(job.indexOf('gh release create'), job.indexOf('--title'));
  const assetLines = createBlock.split('\n')
    .filter((line) => line.includes('release-artifacts/'))
    .map((line) => line.trim().replace(/\\$/, '').trim());
  assert.equal(assetLines.length, 2);
  assert.match(assetLines[0], /^"release-artifacts\/\$\{\{\s*steps\.names\.outputs\.installer\s*\}\}"$/);
  assert.equal(assetLines[1], '"release-artifacts/SHA256SUMS.txt"');
  assert.match(job, /--notes-file "\$\{\{\s*steps\.names\.outputs\.notes\s*\}\}"/);
});

test('cleanup waits for a successful draft release, deletes this run artifact, and confirms none remains', () => {
  const release = readWorkflow('release.yml');
  const job = getJobBlock(release, 'cleanup');
  assert.match(job, /^    needs: release$/m);
  assert.match(job, /^    runs-on: ubuntu-latest$/m);
  assert.deepEqual(jobPermissions(job), { actions: 'write' });
  assert.doesNotMatch(job, /\balways\(\)|\bfailure\(\)|\bcancelled\(\)/);
  assert.match(job, /actions\/runs\/\$GITHUB_RUN_ID\/artifacts/);
  assert.match(job, /gh api --method DELETE/);
  assert.match(job, /repos\/\$GITHUB_REPOSITORY\/actions\/artifacts\/\$id/);
  assert.match(job, /--jq '\.total_count'/);
  assert.match(job, /if \[ "\$count" != "0" \]/);
  assert.match(job, /exit 1/);
  assert.match(job, /No artifacts remain for this run\./);
});

test('workflows use only the automatic GitHub token and no secrets', () => {
  assert.doesNotMatch(allWorkflows, /secrets\./);
  assert.doesNotMatch(allWorkflows, /GITHUB_TOKEN/);
  const tokenRefs = allWorkflows.match(/GH_TOKEN:\s*\$\{\{\s*github\.token\s*\}\}/g) || [];
  assert.equal(tokenRefs.length, 4);
});

test('README and v1.0.0 release notes describe the release page and user-facing limits', () => {
  const readme = read('README.md');
  const notes = read('docs/release-notes/v1.0.0.md');
  assert.equal(readme.includes('No one else has the app'), false);
  assert.match(readme, /GitHub Releases/);
  assert.match(readme, /Haggister-Setup-1\.0\.0\.exe/);
  assert.match(notes, /simple arithmetic/i);
  assert.match(notes, /not legal or financial advice/i);
  assert.match(notes, /Nothing you type is sent anywhere/i);
  assert.match(notes, /may not work in every program/i);
  assert.match(notes, /unsigned/i);
  assert.match(notes, /about 122 MB/i);
});
