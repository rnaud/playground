import {execFileSync} from 'node:child_process';
import {readFileSync, existsSync} from 'node:fs';
import {resolve} from 'node:path';

// Prefer the local game, including uncommitted changes. Some older checkouts
// have fetched the full catalog but don't yet have every experience on disk.
const rev = 'c18a5573dc89773eeba52b8e8496286458a1aa1e';
export function source(file){
  const path=resolve(import.meta.dirname,'../..',file);
  return existsSync(path)?readFileSync(path):
    execFileSync('git',['show',rev+':'+file],{cwd:import.meta.dirname,maxBuffer:16e6});
}
