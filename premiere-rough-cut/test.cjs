const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {assemble} = require('./rough_cut_plugin/index.js');

function fixture() {
    const calls = [];
    const items = ['B', 'A', 'C', 'Offline', 'Seq', 'Bin'].map(name => ({
        name, isSequence: async () => name === 'Seq', isOffline: async () => name === 'Offline',
        getMediaFilePath: async () => '/media/' + name
    }));
    const project = {
        guid: 'project', getSequences: async () => [],
        createSequenceFromMedia: async (name, clips) => {
            calls.push(clips.map(c => c.name));
            return {name};
        },
        openSequence: async () => true
    };
    const app = {
        Project: {getActiveProject: async () => project},
        ProjectUtils: {getSelection: async p => {
            assert.equal(p, project);
            return {getItems: async () => items};
        }},
        ClipProjectItem: {cast: c => c.name === 'Bin' ? null : c}
    };
    const entries = ['A','B','C'].map(name => ({
        nativePath: '/media/' + name, isFile: true,
        getMetadata: async () => name === 'C' ? {dateModified:new Date(1)} :
            {dateCreated:new Date(2), dateModified:new Date(3)}
    }));
    const storage = {getFolder: async () => ({getEntries:async () => entries})};
    return {calls, items, entries, project, app, storage,
        run: (name='Cut', allow=false) => assemble(app, storage, name, allow)};
}

test('filters non-media, sorts by date then name', async () => {
    const f = fixture();
    await f.run();
    assert.deepEqual(f.calls, [['C','A','B']]);
});
test('unmatched path requires opt-in even when the basename matches', async () => {
    const f = fixture();
    f.entries[2].nativePath = '/other/C';
    await assert.rejects(f.run(), /lack dates/);
    await f.run('Cut', true);
    assert.deepEqual(f.calls, [['A','B','C']]);
});
test('no changes after cancellation or empty selection', async () => {
    const f = fixture();
    f.storage.getFolder = async () => null;
    assert.match(await f.run(), /Cancelled/);
    f.items.length = 0;
    await assert.rejects(f.run(), /Select online/);
    assert.equal(f.calls.length, 0);
});
test('rejects blank and conflicting names', async () => {
    const f = fixture();
    await assert.rejects(f.run('  '));
    f.project.getSequences = async () => [{name:'CUT'}];
    await assert.rejects(f.run(), /already exists/);
    assert.equal(f.calls.length, 0);
});
test('project switch aborts creation', async () => {
    const f = fixture();
    let first = true;
    f.app.Project.getActiveProject = async () => {
        if (!first) return {guid:'other'};
        first = false;
        return f.project;
    };
    await assert.rejects(f.run(), /project changed/);
    assert.equal(f.calls.length, 0);
});
test('opening failure never triggers a second creation', async () => {
    const f = fixture();
    f.project.openSequence = async () => {throw Error('host');};
    assert.match(await f.run(), /Open it/);
    assert.equal(f.calls.length, 1);
});
test('creation error is not retried', async () => {
    const f = fixture();
    let count = 0;
    f.project.createSequenceFromMedia = async () => {count++; throw Error('host');};
    await assert.rejects(f.run(), /host/);
    assert.equal(count, 1);
});
test('legacy script uses project view, skips offline items, orders clips and creates once', () => {
    const calls = [];
    const project = {sequences:{numSequences:0}, createNewSequenceFromClips(name, clips) {
        calls.push(Array.from(clips, x => x.name));
        return {sequenceID:'one'};
    }};
    vm.runInNewContext(fs.readFileSync('rough_cut_builder.jsx','utf8'), {
        app:{project,getCurrentProjectViewSelection:() => ['B','A','Offline'].map(name => ({
            name,isOffline:()=>name==='Offline',isSequence:()=>false,getMediaPath:()=>name
        }))},
        File:function(path){this.exists=true;this.created=new Date(path==='A'?1:2);},
        prompt:()=> 'Test',alert:()=>{},confirm:()=>false
    });
    assert.deepEqual(calls,[['A','B']]);
});
