// npm run accept   Records the current build as the accepted state of the model.
//
// Run it after you have looked at what "npm run build" or "npm test" says changed and it is what
// you meant. It refuses a kit that breaks the rules or a view/ that is out of date.
//
// It also ties each new assessment in edit/assessments.json to the model as it is now: the "bound_to"
// block holds fingerprints of the parts involved and of the target's definition. If one of them changes
// later, the assessment stops counting. To accept it again after reviewing it, delete its "bound_to"
// block and run this command.
//
// It changes edit/assessments.json, view/ and accepted.json together: if any step fails, all three are put back.
import {readFile, writeFile, mkdir, mkdtemp, rename, rm, cp, constants} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {ROOT, KIT, VIEW, WORK, ASSESSMENTS, json} from './integrity.mjs';
import {checkKit} from './check.mjs';
import {fingerprintView, readView} from './compare.mjs';
import {confirmation, bindingFor} from './confirmation.mjs';
import {createDirectoryTransaction} from './build-transaction.mjs';
import {acquireBuildLock} from './build-lock.mjs';

const requireSoundKit = async () => {
  const {errors, warnings, facts} = await checkKit();
  if (errors.length || facts.out_of_date?.length) throw Error([...errors, ...warnings, 'Fix the above, run npm run build, then accept.'].join('\n'));
};
// A stop from the keyboard ends the rebuild too; the steps below then put everything back before this process ends.
let stopped = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { stopped = true; });
const cloned = {recursive: true, mode: constants.COPYFILE_FICLONE};   // costs no space on a disk that can share blocks

async function accept() {
  let tied = '';
  await requireSoundKit();

  // New assessments: tie them to the model, then rebuild the lists so the levels in view/ include them.
  const file = await json(ASSESSMENTS), unbound = file.assessments.filter(a => !a.bound_to);
  if (unbound.length) {
    const state = await confirmation(await readView(VIEW), '');
    for (const assessment of unbound) assessment.bound_to = bindingFor(assessment, state);
    const source = path.join(ROOT, ASSESSMENTS), before = await readFile(source);
    await mkdir(WORK, {recursive: true});
    const kept = await mkdtemp(path.join(WORK, 'before-accept-'));
    await cp(VIEW, path.join(kept, 'view'), cloned);
    const stamp = folder => readFile(path.join(folder, 'build-record.json'), 'utf8').catch(() => null);
    putBack = async () => {
      await writeFile(source, before);
      if (await stamp(VIEW) === await stamp(path.join(kept, 'view'))) return;   // never replaced, and another build may be using it
      const lock = await acquireBuildLock(KIT);
      try {
        const old = await createDirectoryTransaction(VIEW);
        await cp(path.join(kept, 'view'), old.stage, cloned);
        await old.commit();
      } finally { await lock.release(); }
    };
    tidy = () => rm(kept, {recursive: true, force: true});
    await writeFile(source, JSON.stringify(file, null, 1) + '\n');
    tied = 'Tied ' + unbound.length + ' new assessment' + (unbound.length === 1 ? '' : 's') + ' to the current model: ' + unbound.map(a => a.id).join(', ') + '.';
    const rebuild = spawnSync(process.execPath, [path.join(ROOT, 'tools/build.mjs'), '--viewer'], {cwd: ROOT, stdio: 'inherit'});
    if (rebuild.status !== 0) throw Error('The lists could not be rebuilt.');
    await requireSoundKit();
  }

  const state = await fingerprintView(VIEW);
  await new Promise(setImmediate);   // lets a stop that arrived during the rebuild be seen
  if (stopped) throw Error('Stopped before the end.');
  const levels = JSON.parse(await readFile(path.join(VIEW, 'assessment-results.json'), 'utf8')).rows_at_each_level;
  const record = path.join(ROOT, 'accepted.json'), fresh = record + '.new';
  await writeFile(fresh, JSON.stringify({what: 'The accepted state of the model: one fingerprint per part, each target\'s definition and outcome, and any confirmation level above 1. Written by "npm run accept".', ...state}, null, 1) + '\n');
  await rename(fresh, record).catch(async error => { await rm(fresh, {force: true}); throw error; });
  putBack = null;   // from here on it is accepted
  if (tied) console.log(tied);
  console.log('Accepted the current build: ' + Object.keys(state.parts).length + ' fingerprints (parts and their variants) recorded in rebuild/accepted.json. Rows at each confirmation level: ' + Object.entries(levels).map(([l, n]) => l + ': ' + n).join(', ') + '.');
}

let putBack = null, tidy = null;
try { await accept(); }
catch (error) {
  console.error(error.message);
  if (putBack) try { await putBack(); console.error('The assessments and view/ are as they were.'); }
  catch (problem) { tidy = null; console.error('They could not be put back: ' + problem.message + '. The view from before is in rebuild/build/, in the newest before-accept folder.'); }
  console.error('Nothing was accepted.');
  process.exitCode = 1;
} finally { await tidy?.(); }
