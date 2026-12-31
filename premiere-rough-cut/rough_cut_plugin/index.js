// UXP panel. Keep host calls behind the assemble boundary for mock tests.
function key(path) {
    const value = path.replace(/\\/g, "/");
    return /^[A-Za-z]:\//.test(value) ? value.toLowerCase() : value;
}

function timestamp(metadata) {
    for (const date of [metadata.dateCreated, metadata.dateModified]) {
        if (date && typeof date.getTime === "function" && date.getTime() > 0) {
            return date.getTime();
        }
    }
    return null;
}

async function assemble(app, storage, input, allowMissing = false) {
    const name = input.trim();
    if (!name || name.length > 120 || /[\x00-\x1f]/.test(name)) {
        throw new Error("Enter a sequence name of 1–120 characters.");
    }
    const project = await app.Project.getActiveProject();
    if (!project) throw new Error("Open a project first.");
    const selection = await app.ProjectUtils.getSelection(project);
    const items = selection ? await selection.getItems() : [];
    const rows = [];
    for (const item of items) {
        try {
            const clip = app.ClipProjectItem.cast(item);
            if (!clip || await clip.isSequence() || await clip.isOffline()) continue;
            const path = await clip.getMediaFilePath();
            if (path) rows.push({ clip, path: key(path), name: String(clip.name || "").toLowerCase(),
                                  order: rows.length, time: null });
        } catch (_) {
            // Some project items (for example bins) cannot be cast to media.
        }
    }
    if (!rows.length) throw new Error("Select online, file-backed clips in the Project panel.");
    const folder = await storage.getFolder();
    if (!folder) return "Cancelled. No sequence created.";
    const pending = new Set(rows.map(row => row.path));
    const dates = new Map();
    for (const entry of await folder.getEntries()) {
        if (!entry.isFile || !entry.nativePath) continue;
        const path = key(entry.nativePath);
        if (!pending.has(path)) continue;
        try {
            dates.set(path, timestamp(await entry.getMetadata()));
        } catch (_) {
            // Explicitly handle unavailable dates below.
        }
    }
    for (const row of rows) row.time = dates.get(row.path) || null;
    const missing = rows.filter(row => !row.time).length;
    if (missing && !allowMissing) {
        throw new Error(missing + " clip(s) lack dates. Choose their folder or enable append by name.");
    }
    rows.sort((a, b) => (a.time || Infinity) - (b.time || Infinity) ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : a.order - b.order));
    const active = await app.Project.getActiveProject();
    if (!active || active.guid.toString() !== project.guid.toString()) {
        throw new Error("Active project changed. Select the clips again.");
    }
    const sequences = await project.getSequences();
    if (sequences.some(seq => seq.name.toLowerCase() === name.toLowerCase())) {
        throw new Error("That sequence name already exists. Choose a new name.");
    }
    const seq = await project.createSequenceFromMedia(name, rows.map(row => row.clip));
    if (!seq) throw new Error("Creation unconfirmed. Check the project before retrying.");
    let opened = false;
    try { opened = await project.openSequence(seq); } catch (_) { /* Already created. */ }
    return "Created " + name + " with " + rows.length + " clip(s). Undated: " + missing + ". Skipped " +
        (items.length - rows.length) + "." + (opened ? "" : " Open it from the Project panel.");
}

if (typeof document !== "undefined") {
    const app = require("premierepro");
    const storage = require("uxp").storage.localFileSystem;
    const input = document.getElementById("seq-name");
    const button = document.getElementById("btn-assemble");
    const status = document.getElementById("status-box");
    const date = new Date();
    input.value = "Rough Cut - " + [date.getFullYear(), ("0" + (date.getMonth() + 1)).slice(-2),
        ("0" + date.getDate()).slice(-2)].join("-");
    let busy = false;
    button.addEventListener("click", async () => {
        if (busy) return;
        busy = true;
        button.disabled = true;
        status.textContent = "Choose the folder containing the selected media.";
        status.className = "status-box status-info";
        try {
            status.textContent = await assemble(app, storage, input.value,
                document.getElementById("allow-missing").checked);
            status.className = "status-box status-success";
        } catch (err) {
            status.className = "status-box status-error";
            status.textContent = (err.message || "Unable to assemble.") + " Check the project before retrying.";
        } finally {
            busy = false;
            button.disabled = false;
        }
    });
} else {
    module.exports = { assemble };
}
