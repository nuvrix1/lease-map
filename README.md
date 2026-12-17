# Lease map

Open `index.html` in a modern browser. The app runs from local files. It makes no requests
for geolocation, remote map tiles or other network resources.

Use **Open JSON** to load your listings. Select a listing to center the map
or a pin to jump to the matching listing. A pin marked with a plus sign
groups nearby listings. Zoom in to separate them or choose a listing in the
group. Drag the map to pan. With the map focused, use the arrow keys to pan,
`+` and `-` to zoom and Home to fit the results. On larger screens, drag
the divider to resize the list.

Search names, aliases, descriptions and notes. Use **Filters** to narrow the
results by rent, availability, bedrooms and lease coverage. The requested
day includes both lease boundaries. If dates are missing or only known to
the month, use **Include uncertain dates** to keep possible matches.

Check **Compare** on two or more listings for a side-by-side table.
Comparisons persist across changes to the filters.

## Local data

Notes live in the current page. **Save JSON** downloads all listings, notes
and map features, including listings hidden by filters. Open the saved file
to resume. Keep files containing addresses, coordinates, notes and other
private data outside the source tree. Reopening the page clears the view.

The file can be an array of listings or an object with `listings` and optional
`features`. For example, this object draws a path between two fictional units.

```json
{
  "listings": [
    {"name": "Unit A", "x": 10, "y": 20, "rent": 500, "beds": 0, "walk": 8},
    {"name": "Unit B", "x": 60, "y": 40, "rent": 750, "beds": 1, "walk": 4}
  ],
  "features": [
    {"type": "line", "points": [[10, 20], [60, 20], [60, 40]]}
  ]
}
```

Every listing requires a name and coordinates. Use a consistent coordinate
system for the entire file.

- Use `x` increasing right and `y` increasing down for schematic maps.
- Use `lat` and `lon` in degrees for geographic maps. The app projects them
  onto a local plane suitable for neighborhood-scale comparisons.
- Features take coordinate pairs in `[x, y]` or `[longitude, latitude]`
  order. Types are `line`, `area` and `label`. Add a text `label` to name
  a feature. Areas require at least three points and lines require two.

Optional fields include numeric monthly `rent` in a common currency, integer
`beds` (zero means studio), and `walk` in minutes. Supply walking times
from a common reference point. The app has no routing service. Text fields
include `status`, `alias`, `description` and `notes`. Lease boundaries
`start` and `end` accept `YYYY-MM-DD` or `YYYY-MM`.

The importer accepts up to 8 MiB, 2,000 listings and 1,000 features with a
combined 50,000 points. Keep your original file. The export retains only
recognized fields.
