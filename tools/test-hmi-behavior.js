// Exercise the JavaScript from installer-patched QML without Ford's Qt types.
// A selection needs both a matching Ford report and a fresh native reply.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const root = process.argv[2];
const read = path => readFileSync(join(root, path), 'utf8').replace(/\r/g, '');
const popup = read('hmirvc/+10inchP/RVCPopup.qml');
const settings = read('hmisettings/driverassistance/+10inchP/RVCSettings.qml');
const disablePath = 'file:///fs/rwdata/yafc/DISABLE';
const confPath = 'file:///fs/rwdata/yafc/camera.conf';
const viewPath = 'file:///fs/tmpfs/yafc-view';
const readyPath = 'file:///fs/tmpfs/yafc-ready';
const sessionPath = 'file:///fs/tmpfs/yafc-v2-session';

function rig(source, files = {}, putError = null) {
    const events = [];
    let failPut = putError;
    class XMLHttpRequest {
        open(method, path, asynchronous) {
            assert.equal(asynchronous, false);
            this.method = method;
            this.path = path;
        }
        send(value) {
            this.status = 0; // Qt local-file status alone does not establish success.
            if (this.method === 'PUT') {
                events.push(['PUT', this.path, value]);
                if (failPut !== null) { this.status = failPut; return; }
                files[this.path] = value;
                this.status = 204;
            }
            this.responseText = files[this.path] ?? '';
        }
        getResponseHeader(name) {
            assert.equal(name, 'Content-Length');
            return this.path in files ? String(this.responseText.length) : '';
        }
    }
    const cameraSource = {
        IPMBRear360: 1, IPMBRearNormal: 2, IPMBRearSplit: 3, IPMBRearZoom: 7,
        IPMBFront360: 4, IPMBFrontNormal: 5, IPMBFrontSplit: 6, ZoomLevelMax: 2,
    };
    const instance = vm.createContext({
        XMLHttpRequest, console: { log() {} }, showFrontCamera: true, visible: true,
        AL2HMIBridge: { RVCSource: cameraSource, rvcSource: { multicameraShowing: 1, rvcZoomLevel: 1 } },
        _hmirvcController: {
            selectRVCView(id) { events.push(['Ford', id]); },
            zoomIn() { events.push(['zoom', 1]); },
            zoomOut() { events.push(['zoom', -1]); },
        },
    });
    for (const [, name, expr] of source.matchAll(/^    (?:readonly )?property \w+ (yafc\w+): (.+)$/gm)) {
        try { instance[name] = vm.runInContext(expr, instance); }
        catch (e) { /* readonly property refs not-yet-set sibling; skip */ }
    }
    for (const fn of source.matchAll(/^    function yafc\w+\([^\n]*\) \{\n[\s\S]*?^    \}/gm))
        vm.runInContext(fn[0], instance);
    for (const name of ['Default', 'Zoom', 'ViewTimeout', 'Cover']) {
        instance[`yafc${name}${name === 'ViewTimeout' ? '' : 'Timer'}`] = {
            running: false,
            restart() { events.push(['start', name]); },
            stop() { events.push(['stop', name]); },
        };
    }
    const views = source.match(/^    readonly property var yafcViews: (\(\{\n[\s\S]+?^    \}\))/m);
    if (views) instance.yafcViews = vm.runInContext(views[1], instance);
    return { instance, events, files, cameraSource, fail(status) { failPut = status; } };
}

// ---- factory fallback (mode, enabled, DISABLE, failed PUT) ----

for (const conf of ['mode=compose\nenabled=0\n', 'mode=pass\n', '']) {
    const { instance, events } = rig(popup, { [confPath]: conf });
    instance.yafcVisibleChanged(true);
    instance.yafcSelectView('frontwide');
    instance.yafcVisibleChanged(false);
    assert.equal(instance.yafcShown, false);
    // Timer stops are internal; no mailbox write and no Ford action.
    assert.deepEqual(events.filter(e => e[0] === 'PUT' || e[0] === 'Ford' || e[0] === 'zoom'), []);
}

for (const marker of ['', 'disabled by USB\n']) {
    const { instance, events } = rig(popup, {
        [confPath]: 'mode=compose\nenabled=1\n', [disablePath]: marker,
    });
    instance.yafcVisibleChanged(true);
    assert.equal(instance.yafcShown, false);
    assert.deepEqual(events, []);
}

// ---- yafcDefaultKey returns correct key for each pref ----

const fronts = { front: ['front', 5], front360: ['front360', 4], '360': ['front360only', 4], frontwide: ['frontwide', 6] };
const rears = { rear: ['rear', 2], rear360: ['rear360', 1], '360': ['full360', 1], rearwide: ['wide', 3] };

for (const [pref, [key, ford]] of Object.entries(fronts)) {
    const { instance } = rig(popup);
    instance.showFrontCamera = true;
    instance.yafcFrontViewPref = pref;
    assert.equal(instance.yafcDefaultKey(true), key, `defaultKey front ${pref} → ${key}`);
}
for (const [pref, [key, ford]] of Object.entries(rears)) {
    const { instance } = rig(popup);
    instance.showFrontCamera = false;
    instance.yafcRearViewPref = pref;
    assert.equal(instance.yafcDefaultKey(false), key, `defaultKey rear ${pref} → ${key}`);
}
// Invalid pref falls back to factory default
{
    const { instance } = rig(popup);
    instance.showFrontCamera = true;
    instance.yafcFrontViewPref = 'invalid';
    assert.equal(instance.yafcDefaultKey(true), 'front360', 'invalid front pref → factory fallback');
}

const session = '111.222.333;';
const config = 'mode=compose\nenabled=1\n';

function report(i, id) {
    i.yafcFordView = i.AL2HMIBridge.rvcSource.multicameraShowing = id;
    i.yafcPoll();
}

function openCamera(id = 1, extra = {}, status = null) {
    const test = rig(popup, { [confPath]: config, [sessionPath]: session, ...extra }, status);
    const i = test.instance;
    i.showFrontCamera = id >= 4 && id <= 6;
    i.yafcFordView = i.AL2HMIBridge.rvcSource.multicameraShowing = id;
    i.yafcVisibleChanged(true);
    return test;
}

function reply({ instance: i, files }, key) {
    assert.ok(i.yafcOutstanding);
    assert.equal(files[viewPath], i.yafcOutstanding);
    files[readyPath] = files[viewPath];
    i.yafcPoll();
    assert.equal(i.yafcActive, true);
    assert.equal(i.yafcShown, true);
    assert.equal(i.yafcViewKey, key);
    assert.equal(i.yafcPendingView, '');
}

function stock(i) {
    assert.equal(i.yafcShown, false);
    assert.equal(i.yafcActive, false);
    assert.equal(i.yafcCover, false);
    assert.equal(i.yafcPanelOpen, false);
}

function poll(i, n) {
    while (n--) i.yafcPoll();
}

for (const [direction, choices] of [['front', fronts], ['rear', rears]]) {
    for (const [pref, [key, id]] of Object.entries(choices)) {
        const t = openCamera(id, { [confPath]: config + direction + '_view=' + pref + '\n' });
        const { instance: i, files: f, events } = t;
        stock(i);
        assert.equal(i.yafcSession, session);
        const first = f[viewPath];
        assert.match(first, /^111\.222\.333;1;1;(\d+,){15}\d+\n$/);
        poll(i, 2);
        assert.equal(f[viewPath], first, 'wait for the current reply');
        reply(t, key);
        assert.notEqual(f[viewPath], first);
        for (let j = 0; j < 10; j++) reply(t, key);
        assert.deepEqual(events.filter(e => e[0] === 'start' && ['Default', 'Cover'].includes(e[1])),
                         [['start', 'Default']]);
        i.yafcVisibleChanged(false);
        stock(i);
        const off = f[viewPath];
        assert.match(off, /;\d+;0;(\d+,){15}\d+\n$/);
        poll(i, 50);
        assert.equal(f[viewPath], off);
    }
}

// Absent/invalid session, old protocol, delayed startup and disabled startup.
for (const initial of ['', 'bad;', '123.456.789', '0.0.0;']) {
    const t = openCamera(1, { [sessionPath]: initial, 'file:///fs/tmpfs/yafc-session': session });
    const { instance: i, files: f } = t;
    poll(i, 50);
    stock(i);
    assert.equal(f[viewPath], undefined);
    f[sessionPath] = session;
    i.yafcPoll();
    stock(i);
    reply(t, 'rear360');
}
{
    const t = openCamera(1, { [confPath]: 'enabled=0\nmode=compose\n' });
    stock(t.instance);
    t.files[confPath] = config;
    t.instance.yafcPoll();
    reply(t, 'rear360');
    t.files[disablePath] = '';
    t.instance.yafcPoll();
    stock(t.instance);
    assert.match(t.files[viewPath], /;0;0,84,/);
}

// Refused writes, stale sequence, edited rectangles and missing ready records.
for (const status of [0, 403]) {
    const t = openCamera(1, {}, status);
    stock(t.instance);
    assert.equal(t.files[viewPath], undefined);
    t.fail(null);
    t.instance.yafcPoll();
    stock(t.instance);
    reply(t, 'rear360');
}
for (const invalid of [s => '', s => s.replace(';1;1;', ';0;1;'),
                       s => s.replace('0,84,', '0,85,'), s => '999.888.777;' + s]) {
    const { instance: i, files: f } = openCamera();
    f[readyPath] = invalid(f[viewPath]);
    poll(i, 50);
    stock(i);
    assert.match(f[viewPath], /;0;0,84,/);
    assert.equal(i.yafcSession, '');
}
{
    const t = openCamera();
    const { instance: i, files: f } = t;
    reply(t, 'rear360');
    const old = f[viewPath];
    i.yafcSelectView('rear');
    stock(i);
    assert.equal(i.yafcPendingView, 'rear');
    i.yafcStarted -= 700; // Ford can take longer than one mailbox lease.
    report(i, 2);
    f[readyPath] = old;
    i.yafcPoll();
    stock(i);
    assert.equal(i.yafcViewKey, 'rear360');
    reply(t, 'rear');
    assert.equal(i.yafcCover, true);
    i.yafcSelectView('wide');
    assert.equal(i.yafcPendingView, '');
    i.yafcCover = false;
    f[readyPath] = f[viewPath];
    i.yafcStarted -= 501; // render-thread stall, even a matching reply is stale
    i.yafcPoll();
    stock(i);
    i.yafcVisibleChanged(false);
    i.yafcVisibleChanged(true);
    reply(t, 'rear');
}
{
    const t = openCamera();
    const { instance: i } = t;
    reply(t, 'rear360');
    i.yafcSelectView('rear');
    t.fail(403);
    report(i, 2);
    poll(i, 8);
    stock(i);
    assert.equal(i.yafcViewKey, 'rear360');
    assert.equal(i.yafcPendingView, '');
    assert.ok(!t.events.some(e => e[0] === 'start' && e[1] === 'Cover'));
}

// A stale native process can leave a previously valid ready file behind.
{
    const t = openCamera();
    reply(t, 'rear360');
    poll(t.instance, 50);
    stock(t.instance);
    assert.equal(t.instance.yafcSession, '');
}
// A valid-looking reply to an overwritten mailbox is insufficient.
{
    const t = openCamera();
    t.files[readyPath] = t.files[viewPath];
    t.files[viewPath] = t.files[viewPath].replace(';1;1;', ';2;1;');
    t.instance.yafcPoll();
    stock(t.instance);
}
// A successful retry without a reply must not extend an active layout.
{
    const t = openCamera();
    reply(t, 'rear360');
    t.fail(403);
    reply(t, 'rear360');
    const i = t.instance;
    i.yafcStarted -= 350;
    const deadline = i.yafcStarted;
    t.fail(null);
    i.yafcPoll();
    assert.equal(i.yafcStarted, deadline);
    i.yafcStarted -= 151;
    i.yafcPoll();
    stock(i);
}
// Releases retry while hidden, stop after a fixed budget and respect restarts.
for (const outcome of ['recover', 'persistent', 'restart', 'newer']) {
    const t = openCamera();
    const { instance: i, files: f, events } = t;
    reply(t, 'rear360');
    t.fail(403);
    const before = events.length;
    i.yafcVisibleChanged(false);
    if (outcome === 'restart') f[sessionPath] = '444.555.666;';
    if (outcome === 'newer') f[viewPath] = session + '99;1;newer';
    if (outcome !== 'persistent') t.fail(null);
    report(i, 2);
    poll(i, 50);
    stock(i);
    assert.equal(events.slice(before).filter(e => e[0] === 'PUT').length,
                 { recover: 2, persistent: 4, restart: 1, newer: 1 }[outcome]);
    if (outcome === 'recover') assert.match(f[viewPath], /;0;0,84,/);
}
{
    const t = openCamera(2);
    const { instance: i, events } = t;
    reply(t, 'rear');
    i.yafcSelectView('zoom');
    stock(i);
    reply(t, 'zoom');
    assert.deepEqual(events.filter(e => e[0] === 'Ford'), []);
    assert.deepEqual(events.filter(e => e[0] === 'zoom'), [['zoom', 1]]);
    for (let j = 0; j < 6; j++) i.yafcSyncZoom();
    assert.equal(events.filter(e => e[0] === 'zoom').length, 3);
    i.AL2HMIBridge.rvcSource.rvcZoomLevel = 2;
    i.yafcCover = false;
    report(i, 7);
    reply(t, 'zoom');
    report(i, 1);
    stock(i);
    for (let j = 0; j < 25; j++) reply(t, 'rear360');
    assert.equal(i.yafcZoom, false);
    assert.match(t.files[viewPath], /;1;0,84,/);
}
{
    const t = openCamera(1, { [confPath]: config + 'rear_view=rear\n' });
    const { instance: i, events } = t;
    reply(t, 'rear360');
    i.yafcApplyDefault();
    assert.deepEqual(events.filter(e => e[0] === 'Ford'), [['Ford', 2]]);
    report(i, 5); // opposite direction is never a substitute
    i.yafcReconcile();
    stock(i);
    report(i, 2);
    stock(i);
}
{
    const t = openCamera(1, { [readyPath]: session + '22;stale', [viewPath]: session + '19;stale' });
    assert.match(t.files[viewPath], /;23;1;/);
    reply(t, 'rear360');
    t.files[sessionPath] = '222.333.444;';
    t.instance.yafcPoll();
    stock(t.instance);
    t.instance.yafcPoll();
    assert.match(t.files[viewPath], /^222\.333\.444;1;1;/);
    reply(t, 'rear360');
}

// A previous tap must not mask later stream changes made by Ford.
for (const [initial, pick, second, next, other, final] of [
    [1, 'rear', 2, 'rear', 1, 'rear360'],
    [4, 'front', 5, 'front', 4, 'front360'],
]) {
    const t = openCamera(initial);
    const i = t.instance;
    reply(t, final);
    i.yafcSelectView(pick);
    report(i, second);
    reply(t, next);
    assert.equal(i.yafcCover, true);
    i.yafcCover = false; // prior dwell has ended
    report(i, other);
    reply(t, final);
    assert.equal(i.yafcCover, false, 'unexpected cover on a Ford-initiated change');
    assert.equal(t.events.filter(e => e[0] === 'start' && e[1] === 'Cover').length, 1);
}

// The default is an opening preference. Ford can supersede it before its timer fires.
for (const settled of [true, false]) {
    const t = openCamera();
    const i = t.instance;
    if (settled) reply(t, 'rear360');
    report(i, 2);
    reply(t, 'rear');
    i.yafcApplyDefault(); // even a queued callback must not issue a command
    assert.equal(i.yafcViewKey, 'rear');
    assert.equal(i.yafcActive, true);
    assert.ok(!t.events.some(e => e[0] === 'Ford'));
}

// Confirming the current view closes the panel and cancels the initial default.
// Changing only the crop on the same stream needs no blackout.
for (const [id, key, crop] of [[1, 'rear360', 'full360'], [4, 'front360', 'front360only']]) {
    const t = openCamera(id);
    const i = t.instance;
    reply(t, key);
    i.yafcPanelOpen = true;
    i.yafcSelectView(key);
    assert.equal(i.yafcPanelOpen, false);
    i.yafcSelectView(crop);
    reply(t, crop);
    assert.equal(i.yafcCover, false);
    assert.ok(!t.events.some(e => e[0] === 'Ford'));
}

// Timers and taps can run before the next heartbeat after a rendering stall.
for (const action of ['tap', 'default', 'zoom']) {
    const t = openCamera(1, { [confPath]: config + 'rear_view=rear\n' });
    const i = t.instance;
    reply(t, 'rear360');
    i.yafcStarted -= 600;
    if (action === 'tap') i.yafcSelectView('rear');
    if (action === 'default') i.yafcApplyDefault();
    if (action === 'zoom') {
        i.AL2HMIBridge.rvcSource.rvcZoomLevel = 2;
        i.yafcSyncZoom();
    }
    assert.ok(!t.events.some(e => e[0] === 'Ford' || e[0] === 'zoom'));
    stock(i);
}

// Another publisher took over. Retire the old popup without overwriting the new record.
for (const action of ['poll', 'tap', 'stream']) {
    const t = openCamera();
    const i = t.instance;
    reply(t, 'rear360');
    const newer = t.files[viewPath].replace(';2;1;', ';99;1;');
    t.files[viewPath] = newer;
    if (action === 'poll') i.yafcPoll();
    if (action === 'tap') i.yafcSelectView('rear');
    if (action === 'stream') report(i, 2);
    stock(i);
    poll(i, 6);
    assert.equal(t.files[viewPath], newer);
    assert.ok(!t.events.some(e => e[0] === 'Ford'));
}

// Optional exhaustive combinations for the synthetic popup. Run with
// YAFC_HMI_SWEEP=1 python3 -I tools/test-hmi.py outside the timed installer test.
if (process.env.YAFC_HMI_SWEEP === '1') {
    const starts = [[1, 'rear360'], [2, 'rear'], [3, 'wide'],
                    [4, 'front360'], [5, 'front'], [6, 'frontwide']];
    const delays = [0, 99, 100, 299, 300, 499, 500, 501, 1100, 2100];
    const faults = ['none', 'write', 'missing', 'disable', 'restart', 'foreign'];
    let cases = 0;
    for (const [initial, key] of starts) {
        for (let id = 0; id <= 8; id++) {
            for (const delay of delays) {
                for (const fault of faults) {
                    const t = openCamera(initial);
                    const { instance: i, files: f } = t;
                    let now = i.yafcStarted;
                    i.Date = { now: () => now };
                    reply(t, key);
                    now += delay;
                    if (fault === 'write') t.fail(403);
                    if (fault === 'missing') delete f[sessionPath];
                    if (fault === 'disable') f[disablePath] = 'x';
                    if (fault === 'restart') f[sessionPath] = '111.222.999;';
                    if (fault === 'foreign') f[viewPath] = session + '99;1;different';
                    const last = f[viewPath];
                    const before = t.events.length;
                    report(i, id);
                    if (fault === 'foreign') assert.equal(f[viewPath], last);
                    if (['missing', 'disable', 'restart', 'foreign'].includes(fault)) stock(i);
                    if (i.yafcActive) assert.ok(i.yafcMatches(i.yafcViewKey));
                    assert.equal(i.yafcCover, false);
                    assert.deepEqual(t.events.slice(before).filter(e => e[0] === 'Ford'), []);
                    i.yafcVisibleChanged(false);
                    now += 600;
                    i.yafcPoll();
                    stock(i);
                    cases++;
                }
            }
        }
    }
    console.log(cases, 'synthetic timing, stream and failure combinations passed');
}

// ---- leaving Zoomed View dwells the cover 300 ms longer ----
{
    const { instance } = rig(popup);
    instance.yafcCoverMs = 700;
    instance.yafcZoomSwitch = true;
    instance.yafcCoverDwell();
    assert.equal(instance.yafcCoverTimer.interval, 1000, 'zoom-out extra');
    assert.equal(instance.yafcZoomSwitch, false, 'extra applied once');
}

// ---- bindings: chrome, height, layout ----

for (const target of ['zoomButton', 'cameraViewButtons', 'pdcImage', 'bottomContainer', 'cancelButton', 'textLabel', 'container']) {
    assert.match(popup, new RegExp(`Binding\\s*\\{\\s*target: ${target}\\b[^}]+when: yafcHideChrome`));
    assert.doesNotMatch(popup, new RegExp(`\\b${target}\\.(?:visible|source|height)\\s*=`));
}
assert.match(popup, /readonly property bool yafcHideChrome: yafcActive && yafcHideChromePref/);
assert.match(popup, /if \(visible\) \{ stockOpen\(\); \} else \{ stockClose\(\); \}/);
for (const id of ['yafcViewButton', 'yafcPanel', 'yafcZoomInButton', 'yafcZoomOutButton']) {
    const itemEnd = popup.match(new RegExp(`^ {16}id: ${id}\\n[\\s\\S]*?^ {12}\\}(,?)$`, 'm'));
    assert.equal(itemEnd?.[1], ',', `${id} must be comma-separated in rootPopupContents`);
}

// ---- settings ----

assert.match(settings, /property bool yafcEnabled:/);
assert.match(settings, /property bool yafcHideChrome:/);
const prefs = rig(settings, { [confPath]: 'enabled=0\nhide_chrome=0\nmode=pass\nview=rear360\n# keep\nfront_view=frontwide\n' });
prefs.instance.yafcLoadConfig();
assert.equal(prefs.instance.yafcEnabled, false);
assert.equal(prefs.instance.yafcHideChrome, false);
assert.equal(prefs.instance.yafcFrontView, 'frontwide');
const toggles = [...settings.matchAll(/onToggleButtonClicked: \{([\s\S]+?)\}/g)];
assert.equal(toggles.length, 2);
for (const [, handler] of toggles) vm.runInContext(handler, prefs.instance);
assert.equal(prefs.instance.yafcEnabled, true);
assert.equal(prefs.instance.yafcHideChrome, true);
assert.match(prefs.files[confPath], /\benabled=1\nhide_chrome=1\nmode=compose\nfront_view=frontwide\n/);
assert.match(prefs.files[confPath], /\bview=rear360\n# keep\n/);
