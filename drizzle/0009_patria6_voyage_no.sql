UPDATE shared_routes
SET payload = json_set(payload, '$.voyageNo', 'VOY/2026/01252'),
    revision = revision + 1,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
    updated_by = 'patria6-voyage-no-20261128'
WHERE id = 'gpx-3a990ba7-3977-4e87-95d5-8e745cf2164f'
  AND coalesce(json_extract(payload, '$.archived'), 0) = 0
  AND coalesce(json_extract(payload, '$.voyageNo'), '') = '';
--> statement-breakpoint
INSERT OR IGNORE INTO route_versions (id, route_id, payload, revision, saved_at, saved_by)
SELECT 'patria6-voyage-no-20261128', id, payload, revision, updated_at, updated_by
FROM shared_routes WHERE id = 'gpx-3a990ba7-3977-4e87-95d5-8e745cf2164f' AND updated_by = 'patria6-voyage-no-20261128';
