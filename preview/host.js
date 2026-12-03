const base = new URL('../', import.meta.url);
const frame = document.querySelector('iframe');
const loading = document.querySelector('#loading');
const importDialog = document.querySelector('#import-dialog');
const importInput = document.querySelector('#import-file');
const importError = document.querySelector('#import-error');
let importKind;
const storageKey = 'tavern-preview-selection-v2';
const revision = /^[a-z0-9][a-z0-9._-]{0,79}$/i;
const blank = { theme: null, scripts: null };
const emptyState = { selection: 'latest', local: blank, cached: null };

let state = readState();
let source;
let catalog = [];
let applied = blank;
let status = '';
let requestNumber = 0;

function readState() {
    try {
        const saved = JSON.parse(localStorage.getItem(storageKey));
        if (saved && typeof saved.selection === 'string') return saved;
    } catch (error) {
        console.warn('Could not read preview preferences', error);
    }
    return structuredClone(emptyState);
}

function save() {
    try {
        localStorage.setItem(storageKey, JSON.stringify(state));
        return '';
    } catch {
        return '；浏览器存储空间不足，本次刷新前有效';
    }
}

function reply(type) {
    frame.contentWindow?.postMessage({
        channel: 'tavern-preview-host', type, status, catalog,
        selection: state.selection, ...(type === 'init' ? applied : {}),
    }, '*');
}

function boot() {
    frame.srcdoc = source;
    frame.hidden = false;
    loading.hidden = true;
}

function resource(path, directory) {
    if (typeof path !== 'string' ||
        !path.startsWith(directory + '/') ||
        !/^[a-z0-9._/-]+\.json$/i.test(path) ||
        path.split('/').some(part => !part || part === '..' || part === '.')) {
        throw new Error('发布文件路径无效');
    }
    return new URL(path, base);
}

async function read(url, cacheBuster) {
    url.searchParams.set('v', cacheBuster);
    const response = await fetch(url, {
        cache: 'no-store', credentials: 'omit', redirect: 'error',
        signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('HTTP ' + response.status + ' · ' + url.pathname);
    return response;
}

async function getJson(url, cacheBuster) {
    const response = await read(url, cacheBuster);
    return response.json();
}

function validateTheme(theme) {
    if (!theme || typeof theme !== 'object' || Array.isArray(theme) ||
        (typeof theme.name !== 'string' && typeof theme.custom_css !== 'string') ||
        ('custom_css' in theme && typeof theme.custom_css !== 'string')) {
        throw new Error('主题 JSON 格式无效');
    }
}

function validateScripts(scripts) {
    const list = Array.isArray(scripts) ? scripts : scripts?.scripts ?? [scripts];
    if (!Array.isArray(list) || !list.length ||
        list.some(script => !script || typeof script.content !== 'string')) {
        throw new Error('脚本 JSON 缺少 content');
    }
}

function validateRelease(release) {
    if (release?.schema !== 1 || typeof release.version !== 'string' ||
        !revision.test(release.version) || typeof release.label !== 'string' ||
        !Object.hasOwn(release, 'theme') || !Object.hasOwn(release, 'scripts')) {
        throw new Error('发布清单格式无效');
    }
    if (release.theme !== null) resource(release.theme, 'themes');
    if (release.scripts !== null) resource(release.scripts, 'scripts');
    return release;
}

async function select(selection, startup = false) {
    const request = ++requestNumber;
    const nonce = crypto.randomUUID();
    let next = blank;
    let version = null;
    try {
        let latest;
        if (startup || selection === 'latest' || selection.startsWith('release:')) {
            latest = validateRelease(await getJson(new URL('preview/latest.json', base), nonce));
            if (request !== requestNumber) return;
            catalog = [latest, ...(Array.isArray(latest.history) ? latest.history : [])]
                .filter(item => typeof item?.version === 'string' && revision.test(item.version) &&
                    typeof item.label === 'string')
                .filter((item, index, all) => all.findIndex(entry => entry.version === item.version) === index)
                .map(({ version, label }) => ({ version, label }));
        }
        if (selection === 'local') {
            next = state.local || blank;
            status = '本机导入';
        } else if (selection === 'original') {
            status = '原版默认';
        } else {
            const id = selection === 'latest' ? latest.version : selection.slice('release:'.length);
            if (!catalog.some(entry => entry.version === id)) throw new Error('找不到该历史版本');
            const release = id === latest.version ? latest : validateRelease(await getJson(
                resource('releases/' + id + '.json', 'releases'), nonce));
            if (release.version !== id) throw new Error('版本编号与清单不一致');
            const [theme, scripts] = await Promise.all([
                release.theme === null ? null : getJson(resource(release.theme, 'themes'), nonce),
                release.scripts === null ? null : getJson(resource(release.scripts, 'scripts'), nonce),
            ]);
            if (request !== requestNumber) return;
            if (theme !== null) validateTheme(theme);
            if (scripts !== null) validateScripts(scripts);
            next = { theme, scripts };
            version = id;
            status = release.label + ' · ' + id;
        }
        if (request !== requestNumber) return;
        state.selection = selection;
        if (version) state.cached = { selection, version, payload: next };
        if (selection === 'original') {
            state.local = blank;
            state.cached = null;
        }
        applied = next;
        status += save();
        boot();
    } catch (error) {
        if (request !== requestNumber) return;
        if (startup) {
            if (selection === 'local') applied = state.local || blank;
            if (state.cached?.selection === selection) applied = state.cached.payload;
            status = '发布清单暂不可用 · ' + error.message;
            if (state.cached?.selection === selection) status += ' · 暂用 ' + state.cached.version;
            boot();
        } else {
            status = '切换失败 · ' + error.message;
            reply('status');
        }
    }
}

window.addEventListener('message', event => {
    if (event.origin !== 'null' || event.source !== frame.contentWindow ||
        event.data?.channel !== 'tavern-preview') return;
    const data = event.data;
    if (data.type === 'ready') {
        reply('init');
    } else if (data.type === 'select') {
        if (['latest', 'original', 'local'].includes(data.selection) ||
            catalog.some(entry => 'release:' + entry.version === data.selection)) {
            void select(data.selection);
        }
    } else if (data.type === 'open-import' && ['theme', 'scripts'].includes(data.kind)) {
        if (importDialog.open) return;
        importKind = data.kind;
        document.querySelector('#import-heading').textContent =
            importKind === 'theme' ? '导入主题 JSON' : '导入脚本 JSON';
        importInput.value = '';
        importError.hidden = true;
        importDialog.showModal();
    } else if (data.type === 'clear-script') {
        applyLocal({ ...applied, scripts: null });
    }
});

function applyLocal(next) {
    ++requestNumber;
    state.selection = 'local';
    state.local = applied = next;
    status = '本机导入' + save();
    boot();
}

importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    const kind = importKind;
    importError.hidden = true;
    try {
        if (file.size > 12 * 1024 * 1024) throw new Error('文件超过 12 MB');
        const value = JSON.parse(await file.text());
        if (kind === 'theme') validateTheme(value);
        else validateScripts(value);
        if (!importDialog.open || importInput.files?.[0] !== file) return;
        importDialog.close();
        applyLocal({ ...applied, [kind]: value });
    } catch (error) {
        if (!importDialog.open || importInput.files?.[0] !== file) return;
        importError.textContent = '导入失败 · ' + error.message;
        importError.hidden = false;
        importInput.value = '';
    }
});

try {
    const [shellResponse, cssResponse, fontResponse] = await Promise.all([
        read(new URL('preview/shell.html', base), crypto.randomUUID()),
        read(new URL('preview/native-ui.css', base), crypto.randomUUID()),
        read(new URL('preview/native-fonts.css', base), crypto.randomUUID()),
    ]);
    const [shellText, nativeCss, nativeFonts] = await Promise.all([shellResponse.text(), cssResponse.text(), fontResponse.text()]);
    source = shellText.replace('<style id="preview-custom-css">', () => '<style id="preview-native-ui">' + nativeCss + '</style><style id="preview-native-fonts">' + nativeFonts + '</style><style id="preview-custom-css">');
    await select(state.selection, true);
} catch (error) {
    loading.textContent = '仿真酒馆载入失败 · ' + error.message;
}
