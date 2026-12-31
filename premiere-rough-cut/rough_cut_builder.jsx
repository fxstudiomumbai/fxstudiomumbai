/**
 * Premiere Pro Rough-Cut Builder
 * 
 * Version: 1.1.0
 * Author: Antigravity Code Assistant
 * Description: Assembles selected project items in chronological order into a new sequence.
 * Legacy ExtendScript. See README.md for host requirements and usage.
 */
(function () {
    // 1. Validation: Ensure Premiere Pro has an open project
    if (!app.project) {
        alert("Error: No open project found. Please open a Premiere Pro project first.");
        return;
    }

    // 2. Retrieve selection from the Project panel
    if (!app.getCurrentProjectViewSelection) {
        alert("This host lacks Project panel selection support.");
        return;
    }
    var selection = app.getCurrentProjectViewSelection();
    if (!selection || selection.length === 0) {
        alert("Information: Please select one or more clips in the Project panel first.");
        return;
    }

    // 3. Filter selection to include only source clips, excluding sequences, bins, and offline elements
    var validClips = [];
    for (var i = 0; i < selection.length; i++) {
        var item = selection[i];
        if (!item) continue;

        try {
            if (item.isSequence() || item.isOffline() || !item.getMediaPath()) continue;
            validClips.push(item);
        } catch (ignored) {
            // Bins and unsupported project items are not source clips.
        }
    }

    if (validClips.length === 0) {
        alert("Information: No valid video/audio source clips found in selection.\n\nPlease select clips (not bins or sequences) to build a rough cut.");
        return;
    }

    // Helper: Formats current date as YYYY-MM-DD
    function getFormattedDate() {
        var d = new Date();
        var month = "" + (d.getMonth() + 1);
        var day = "" + d.getDate();
        var year = d.getFullYear();

        if (month.length < 2) month = "0" + month;
        if (day.length < 2) day = "0" + day;

        return [year, month, day].join("-");
    }

    // Helper: Resolves the creation/modification timestamp of the media file on disk
    function getClipTimestamp(projectItem) {
        var mediaPath = "";
        try {
            mediaPath = projectItem.getMediaPath();
        } catch (e) {
            // Some virtual clip items may not have a media path
        }

        try {
            if (!mediaPath) return 0;
            var file = new File(mediaPath);
            if (file.exists) {
                // Read OS-level creation date, falling back to modified date if needed
                if (file.created && file.created.getTime() > 0) {
                    return file.created.getTime();
                }
                if (file.modified && file.modified.getTime() > 0) {
                    return file.modified.getTime();
                }
            }
        } catch (ignored) { return 0; }
        return 0;
    }

    // 4. Sort clips based on media file timestamp, falling back to alphabetical clip name
    var sortedMetaDataList = [];
    for (var j = 0; j < validClips.length; j++) {
        var clip = validClips[j];
        sortedMetaDataList.push({
            item: clip,
            name: clip.name ? clip.name.toLowerCase() : "",
            order: j,
            timestamp: getClipTimestamp(clip)
        });
    }

    sortedMetaDataList.sort(function (a, b) {
        // Sort chronologically by timestamp (oldest first)
        if (a.timestamp !== b.timestamp) {
            return (a.timestamp || Infinity) - (b.timestamp || Infinity);
        }
        // Secondary sort alphabetically by clip name
        if (a.name < b.name) return -1;
        if (a.name > b.name) return 1;
        return a.order - b.order;
    });

    // Reconstruct the array of project items in the sorted order
    var finalSortedClips = [];
    for (var k = 0; k < sortedMetaDataList.length; k++) {
        finalSortedClips.push(sortedMetaDataList[k].item);
    }

    // 5. Prompt editor for sequence name
    var defaultSeqName = "Rough Cut - " + getFormattedDate();
    var sequenceName = prompt("Enter a name for the new rough-cut sequence:", defaultSeqName);
    
    // If the user cancelled the dialog
    if (sequenceName === null) {
        return;
    }
    sequenceName = sequenceName.replace(/^\s+|\s+$/g, "");
    if (!sequenceName || sequenceName.length > 120 || /[\x00-\x1f]/.test(sequenceName)) {
        alert("Enter a sequence name of 1–120 characters.");
        return;
    }
    var sequences = app.project.sequences;
    for (var n = 0; n < sequences.numSequences; n++) {
        if (sequences[n].name.toLowerCase() === sequenceName.toLowerCase()) {
            alert("That sequence name already exists.");
            return;
        }
    }
    if (!sortedMetaDataList[sortedMetaDataList.length - 1].timestamp &&
        !confirm("Some dates are unavailable. Append undated clips by name?")) return;

    var result;
    try {
        result = app.project.createNewSequenceFromClips(sequenceName, finalSortedClips);
    } catch (error) {
        alert("Creation unconfirmed. Check the project before retrying.");
        return;
    }
    if (!result) {
        alert("Creation unconfirmed. Check the project before retrying.");
        return;
    }
    try { app.project.openSequence(result.sequenceID); } catch (ignored) {}
    alert("Created " + sequenceName + " with " + finalSortedClips.length +
          " clip(s). Skipped " + (selection.length - finalSortedClips.length) + ".");
})();
