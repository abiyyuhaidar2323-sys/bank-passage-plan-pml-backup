import { sqliteTable, text, integer, index, primaryKey } from 'drizzle-orm/sqlite-core';
export const locationZones = sqliteTable('location_zones', {
  id: text('id').primaryKey(),
  payload: text('payload').notNull(),
  deletedAt: text('deleted_at'),
});
export const sharedRoutes = sqliteTable('shared_routes', {
 id: text('id').primaryKey(), payload: text('payload').notNull(), revision: integer('revision').notNull(),
 updatedAt: text('updated_at').notNull(), updatedBy: text('updated_by').notNull()
});
export const routeVersions = sqliteTable('route_versions', {
 id: text('id').primaryKey(), routeId: text('route_id').notNull(), payload: text('payload').notNull(),
 revision: integer('revision').notNull(), savedAt: text('saved_at').notNull(), savedBy: text('saved_by').notNull()
});
export const voyages = sqliteTable('voyages', {
 vesselId: text('vessel_id').primaryKey(), payload: text('payload').notNull(), revision: integer('revision').notNull(),
 updatedAt: text('updated_at').notNull(), updatedBy: text('updated_by').notNull()
});
export const voyageEvents = sqliteTable('voyage_events', {
 id: text('id').primaryKey(), vesselId: text('vessel_id').notNull(), voyageId: text('voyage_id').notNull(),
 payload: text('payload').notNull(), action: text('action').notNull(), revision: integer('revision').notNull(),
 savedAt: text('saved_at').notNull(), savedBy: text('saved_by').notNull()
});

export const panduJobs = sqliteTable('pandu_jobs', {
  id: text('id').primaryKey().notNull(),
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  provider: text('provider').notNull(),
  payload: text('payload').notNull(),
  created: integer('created').notNull(),
  available: integer('available').notNull(),
  total: integer('total').notNull(),
  done: integer('done').notNull().default(0),
  status: text('status').notNull().default('queued'),
  state: text('state'),
  reason: text('reason'),
  attempts: integer('attempts').notNull().default(0),
  lease: text('lease'),
  routeKey: text('route_key'),
  startedAt: integer('started_at'),
  weatherMs: integer('weather_ms').notNull().default(0),
  leaseUntil: integer('lease_until').notNull().default(0),
}, table => [index('pandu_jobs_ready').on(table.status,table.available,table.leaseUntil)]);

export const panduJobParts = sqliteTable('pandu_job_parts', {
  id: text('id').notNull().references(()=>panduJobs.id,{onDelete:'cascade'}),
  offset: integer('offset').notNull(),
  data: text('data').notNull(),
}, table => [primaryKey({columns:[table.id,table.offset]})]);

export const fleetArchive = sqliteTable('fleet_archive', {
 vesselId: text('vessel_id').primaryKey(),
 archived: integer('archived').notNull().default(0),
 updatedAt: text('updated_at').notNull(),
});
