import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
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
