"""Generate D1 restore SQL from the sibling production API snapshots."""

import json
from pathlib import Path


def load_records(filename, key):
    payload = json.loads(Path(__file__).with_name(filename).read_text(encoding="utf-8"))
    records = payload[key]
    ids = [str(record["id"]) for record in records]
    if not ids or len(set(ids)) != len(ids):
        raise ValueError(f"{filename} is empty or contains duplicate IDs")
    return records


def sql_text(value):
    return "'" + value.replace("'", "''") + "'"


def sql_json(value):
    return sql_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")))


def restore_statements(routes, zones):
    for route in routes:
        payload = {key: value for key, value in route.items()
                   if key not in {"shared", "revision", "updatedAt"}}
        revision = route["revision"]
        if type(revision) is not int or revision < 0:
            raise ValueError(f"Invalid revision for route {route['id']}")
        values = (sql_text(str(route["id"])), sql_json(payload), str(revision),
                  sql_text(route["updatedAt"]), "'github-restore-2026-12-01'")
        yield (
            "INSERT INTO shared_routes (id, payload, revision, updated_at, updated_by) "
            f"VALUES ({', '.join(values)}) ON CONFLICT(id) DO UPDATE SET "
            "payload=excluded.payload, revision=excluded.revision, "
            "updated_at=excluded.updated_at, updated_by=excluded.updated_by "
            "WHERE excluded.revision > shared_routes.revision OR "
            "(excluded.revision = shared_routes.revision "
            "AND excluded.updated_at > shared_routes.updated_at);"
        )

    for zone in reversed(zones):
        yield (
            "INSERT INTO location_zones (id, payload) "
            f"VALUES ({sql_text(str(zone['id']))}, {sql_json(zone)}) "
            "ON CONFLICT(id) DO UPDATE SET payload=excluded.payload "
            "WHERE location_zones.deleted_at IS NULL;"
        )


if __name__ == "__main__":
    routes = load_records("routes-api.json", "routes")
    zones = load_records("zones-api.json", "locations")
    print("\n".join(restore_statements(routes, zones)))
