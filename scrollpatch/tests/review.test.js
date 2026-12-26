const test = require('node:test');
const assert = require('node:assert/strict');
const {groupChanges, layout, firstVisible, mask} = require('../src/review.js');

const runs = [
  {type:'insert',a:0,b:0,n:72,x0:0,x1:800,pixels:57600},
  {type:'equal',a:0,b:72,n:560},
  {type:'change',a:560,b:632,n:10,x0:680,x1:740,pixels:500},
  {type:'equal',a:570,b:642,n:4},
  {type:'change',a:574,b:646,n:8,x0:710,x1:760,pixels:200},
  {type:'equal',a:582,b:654,n:520},
  {type:'delete',a:1102,b:1174,n:10,x0:0,x1:800,pixels:8000},
];
test('groups nearby changes with the original coordinates and exact count', () => {
  const groups = groupChanges(runs);
  assert.deepEqual(groups, [
    {type:'insert',a0:0,a1:0,b0:0,b1:72,x0:0,x1:800,pixels:57600},
    {type:'change',a0:560,a1:582,b0:632,b1:654,x0:680,x1:760,pixels:700},
    {type:'delete',a0:1102,a1:1112,b0:1174,b1:1174,x0:0,x1:800,pixels:8000},
  ]);
  assert.equal(groupChanges(runs,0).length,4);
});
test('folds only unchanged rows and preserves the two coordinate systems', () => {
  const groups = groupChanges(runs);
  const flat = layout(runs, groups, 0.5, false);
  const folded = layout(runs, groups, 0.5, true);
  assert.equal(flat.height, 592);
  assert.deepEqual(flat.marks, [{top:0,end:36},{top:316,end:327},{top:587,end:592}]);
  assert.deepEqual(folded.marks, [{top:0,end:36},{top:136,end:147},{top:247,end:252}]);
  assert.equal(folded.rows.filter(s => s.type === 'fold').length, 2);
  assert.equal(folded.rows[3].a,496);
  assert.equal(folded.rows[3].b,568);
  assert.equal(firstVisible(folded.rows,36),1);
  assert.equal(firstVisible(folded.rows,252),folded.rows.length);
});
test('empty comparisons and interleaved insert/delete bands', () => {
  assert.deepEqual(groupChanges([]), []);
  const runs = [{type:'delete',n:3,a:0,b:0,pixels:3,x0:0,x1:1},
    {type:'insert',n:4,a:3,b:0,pixels:4,x0:0,x1:1}];
  const groups = groupChanges(runs);
  assert.equal(groups[0].type,'change');
  assert.deepEqual(layout(runs,groups,1,false).marks,[{top:0,end:7}]);
});
test('overlay uses the new row offset, including alpha-only edits', () => {
  const a = {width:2, data:new Uint8ClampedArray(8)};
  const b = {width:2, data:new Uint8ClampedArray(16)};
  b.data[15] = 1;
  const result = mask(a,b,[{type:'change',a:0,b:1,n:1,x0:0,x1:2}]);
  assert.equal(result[15], 200);
  assert.equal(result[7], 0);
  assert.equal(result[11], 0);
});
test('two nearby additions remain additions when separated by an unchanged gap', () => {
  const { compare } = require('../src/align.js');
  const sample = str => ({
    width:1, height:str.length,
    data:new Uint8ClampedArray([...str].flatMap(c => [c.charCodeAt(0),0,0,255]))
  });
  const a = sample('ABCDEFGHIJKLMN');
  const b = sample('ABXXCDEYYFGHIJKLMN');
  for (const [left, right, type] of [[a,b,'insert'],[b,a,'delete']]) {
    const result = compare(left,right);
    const groups = groupChanges(result.segments);
    assert.deepEqual(groups.map(g=>g.type),[type,type]);
    assert.deepEqual(groups.map(g=>g.pixels),[2,2]);
    assert.deepEqual(layout(result.segments,groups,1,false).marks,[{top:2,end:4},{top:7,end:9}]);
  }
});
