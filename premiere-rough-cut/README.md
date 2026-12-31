# Premiere Pro Rough-Cut Builder

Turn selected Project panel clips into a new sequence ordered by media file dates. Useful for a first assembly of dailies from one shoot.

**Preview release.** Tested with simulated Adobe APIs only. Save your project and try a copy first. The tool adds a sequence and attempts to open it. It does not save the project or modify source media.

## UXP panel

1. Download the project folder. Open Premiere Pro (manifest target 25.6+) and Adobe UXP Developer Tool. Enable developer mode if prompted.
2. Use **Add Plugin** to select [rough_cut_plugin/manifest.json](rough_cut_plugin/manifest.json), load the plugin and open **Rough-Cut Builder** from the UXP plugins menu.
3. Select imported clips in the **Project** panel. Enter an unused sequence name and click **Assemble Selection**.
4. Pick the folder holding the source files. The panel checks direct children only. Cancel to leave the project unchanged.

The panel requests access to a folder you choose. It reads metadata for matching paths without requesting full disk or network permissions. It does not store permission tokens. If dates are missing, assembly stops unless you check **Append undated clips by name**. This can include clips from other folders. If all dates are missing, enabling that option gives a name-only sort.

## Legacy ExtendScript alternative

On hosts supporting ExtendScript and the current Project view selection API, select clips and run [rough_cut_builder.jsx](rough_cut_builder.jsx) using a compatible JSX runner targeting Premiere Pro, such as the ExtendScript Debugger for VS Code. Enter a unique name. This script reads file dates directly from selected source paths across folders. It asks before appending undated clips.

## Ordering and limits

Both versions skip bins, sequences, offline clips and items without a usable source path. They prefer filesystem creation time, then modification time. Equal dates use case-insensitive clip names and then selection order. Copying footage can change these timestamps. Check the resulting order against your camera logs when capture time matters.

If creation fails or the timeline does not open, check the Project panel before retrying. The tool makes one creation attempt per action.

## Development

Run `node --test test.cjs` from this directory using Node.js 20+. No npm installation is needed. Tests simulate selection, file metadata, cancellation, project changes and creation errors. They do not verify Adobe UI rendering, plugin loading or timeline behavior.
