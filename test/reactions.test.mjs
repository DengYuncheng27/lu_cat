import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createReactions} from '../src/reactions.js';

function setup(t){
  const lines=[];
  t.mock.timers.enable({apis:['setTimeout','Date']});
  t.mock.method(performance,'now',()=>Date.now());
  return {lines,tick:ms=>t.mock.timers.tick(ms),...createReactions(text=>lines.push(text))};
}

test('a long stroke has one readable caption and no backlog',t=>{
  const {contact,react,release,lines,tick}=setup(t);
  contact(true);
  react('头','part');tick(200);react('背','part');tick(300);
  react('尾巴','part');tick(6000);react('踩奶');
  assert.equal(lines.length,1);
  assert.ok(lines[0]&&!['头','背','尾巴'].includes(lines[0]));
  release();tick(950);
  assert.equal(lines[1],'');
  react('爪子','part');tick(500);
  assert.equal(lines[2],'爪子');
});

test('quick repeat touches leave a caption alone, explicit actions respond immediately',t=>{
  const {contact,react,release,lines,tick}=setup(t);
  contact(true);react('耳朵','part');release();tick(500);
  contact(true);react('尾巴','part');release();tick(3900);
  assert.deepEqual(lines,['耳朵']);
  react('打盹','action');react('打盹','action');react('抬头','action');
  assert.deepEqual(lines,['耳朵','打盹','抬头']);
});

test('the second finger cancels a pending touch, not an existing caption',t=>{
  const {react,cancelPending,tick,lines}=setup(t);
  react('耳朵','part');cancelPending();tick(600);
  assert.ok(!lines.some(Boolean));
  react('打盹','action');cancelPending();tick(600);
  assert.equal(lines.at(-1),'打盹');
});
