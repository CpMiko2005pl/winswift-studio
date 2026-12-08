'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { context, base } = require('./build-harness');

(async () => {
  const root = fs.mkdtempSync(path.join(base, 'Debug Linux '));
  const file = path.join(root, 'main.swift');
  fs.writeFileSync(file, 'let value = 42\nprint(value)\n');
  await context.refreshEnv();
  const result = await context.buildFolderProject(root, (await context.toolchainInfo()).version);
  assert.ok(result.ok);
  let onStop;
  const stopped = new Promise(resolve => { onStop = resolve; });
  context.debugNotice = (channel, event) => {
    if (channel === 'debug:event' && event.event === 'stopped' &&
        event.frames.some(frame => frame.path === file && frame.line === 2)) onStop();
  };
  vm.runInContext('send = debugNotice', context);
  const debug = context.debugPrepare({ debug: true, breakpoints: [{ path: file, line: 2 }] });
  assert.ok(debug);
  let timer;
  const run = context.runProgram(result.exe, [], root, debug);
  try {
    await Promise.race([stopped, run.then(() => { throw Error('Process exited before breakpoint'); }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Breakpoint timeout')), 90000); })]);
    console.log('PASS LLDB breakpoint at main.swift:2');
  } finally {
    clearTimeout(timer);
    await context.stopJob();
    await run;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
