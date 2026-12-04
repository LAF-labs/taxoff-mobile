import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');
const ROOT_DOCS = ['AGENTS.md', 'CLAUDE.md'];
const ROOT_BUDGET = 1600;
const OUR_REPOS = new Set(['taxoff', 'taxoff-mobile']);

const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('루트 에이전트 문서(AGENTS.md, CLAUDE.md)', () => {
  it('자동 검사가 못 잡는 것만 적어 짧게 둔다', () => {
    const bytes = ROOT_DOCS.reduce((n, f) => n + Buffer.byteLength(read(f)), 0);
    assert.ok(bytes <= ROOT_BUDGET, `${bytes}바이트 > ${ROOT_BUDGET}. 규칙을 더하려면 먼저 시험이나 검사로 만들 수 있는지 본다`);
  });

  it('가리키는 경로와 저장소가 모두 있다', () => {
    const missing: string[] = [];
    for (const f of ROOT_DOCS) {
      const text = read(f);
      for (const m of text.matchAll(/`([^`\s]+)`|\]\((?!https?:)([^)\s]+)\)|^@(\S+)$/gm)) {
        const ref = m[1] ?? m[2] ?? m[3] ?? '';
        if (fs.existsSync(path.join(ROOT, ref.split('/')[0] ?? '')) && !fs.existsSync(path.join(ROOT, ref))) missing.push(`${f}: ${ref}`);
      }
      for (const m of text.matchAll(/github\.com\/LAF-labs\/([\w.-]+)/g)) if (!OUR_REPOS.has(m[1] ?? '')) missing.push(`${f}: 저장소 ${m[1]}`);
    }
    assert.deepEqual(missing, []);
  });
});
