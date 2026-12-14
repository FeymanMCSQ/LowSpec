# CSV exports

**Export CSV**, beside the catalogue result count, downloads every game in the current results across all pages. It uses the last completed search, including title, genre, budget, compatibility category, fallback view and submitted PC configuration. Editing a hardware field without running a search does not change that search's export.

The small **CSV** actions beside Processor, Graphics card and System memory download those option lists. CPU/GPU files include stable IDs, display names, aliases, variant flags, linked integrated graphics where available, snapshot and performance-model version. Memory exports contain GiB and MiB values, including a custom memory value added by hardware import. These actions are also available inside the game-page PC picker.

Game columns include Steam AppID, title, snapshot price in USD, genres, gameplay tags, review figures, compatibility classification, confidence, suitability bounds, component states and evidence identifiers, source ID, selected hardware and applied search settings. Artwork and Steam links remain URL strings. Blank values mean the corresponding data is absent or no PC assessment was requested. Suitability values are relative estimates, not FPS or statistical probabilities.

Downloads use UTF-8 with a byte-order mark, quoted cells and CRLF row endings. Lists use JSON inside their cells. Text beginning like a spreadsheet formula is prefixed with an apostrophe so opening the download does not execute it.

The shared `/api/games` handler accepts `format=csv`. Each response contains at most 1,000 matching rows, using the same queries and ranking as the catalogue. The browser fetches the batches sequentially and combines them into one download. `X-Export-Page`, `X-Export-Pages`, `X-Export-Rows`, `X-Export-Count` and `X-Catalogue-Snapshot` describe each response. Batch two and later omit the column header. Regular JSON pagination remains unchanged.

Progress and **Cancel export** appear only during a game export. Cancelling, changing the search, a failed request or detecting a changed snapshot discards the unfinished download. Exports use the data already available in the current environment and require no additional service.
